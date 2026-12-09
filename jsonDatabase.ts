import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import type {
  AppState,
  Bill,
  CustomerRecord,
  JsonBackupMeta,
  JsonCollectionMeta,
  JsonCollectionName,
  JsonDatabaseSummary,
  MenuItem,
  Offer,
  Order,
  RestaurantSettings,
  StaffMember,
  TableEntity,
  TableMessage,
} from './src/types.ts';
import {
  clampGeofenceRadius,
  DEFAULT_GEOFENCE_RADIUS_METERS,
  isValidLatitude,
  isValidLongitude,
} from './src/utils/geo.ts';

export const JSON_COLLECTIONS: readonly JsonCollectionName[] = [
  'settings',
  'tables',
  'menu',
  'orders',
  'bills',
  'staff',
  'offers',
  'customers',
  'messages',
] as const;

const MAX_RECORDS_PER_COLLECTION = 2000;
const MAX_BACKUPS_KEPT = 20;
const SAFE_BACKUP_FILENAME = /^[a-zA-Z0-9_-]{3,80}\.json$/;

export function isValidCollectionName(name: string): name is JsonCollectionName {
  return (JSON_COLLECTIONS as readonly string[]).includes(name);
}

/** Recursively strips prototype-pollution keys from untrusted JSON objects. */
function stripUnsafeKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripUnsafeKeys(item)) as unknown as T;
  }
  if (input !== null && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      clean[key] = stripUnsafeKeys(value);
    }
    return clean as T;
  }
  return input;
}

/** Ensures image or app URLs cannot carry javascript:, data:, or vbscript: payloads. */
function sanitizeSafeUrl(value: unknown, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 300);
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? fallback : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    // Reject invalid URLs
  }
  return fallback;
}

function sanitizeString(value: unknown, fallback: string, maxLen = 200): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, maxLen);
  return trimmed || fallback;
}

function sanitizeNumber(value: unknown, fallback: number, min = 0, max = 10_000_000): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function parseCoordOrNull(
  value: unknown,
  validator: (num: unknown) => num is number,
  fallback: number | null | undefined
): number | null {
  if (value === null || value === '') return null;
  if (value === undefined) return fallback ?? null;
  const num = Number(value);
  if (validator(num)) {
    return Number(num.toFixed(6));
  }
  return fallback ?? null;
}

function parseBoolSetting(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    if (s === 'true' || s === 'yes' || s === '1') return true;
    if (s === 'false' || s === 'no' || s === '0' || s === '') return false;
  }
  if (typeof value === 'number') return value !== 0;
  return fallback;
}

function validateSettings(raw: unknown, fallback: RestaurantSettings): RestaurantSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('settings.json must be a JSON object.');
  }
  const obj = stripUnsafeKeys(raw as Record<string, unknown>);
  const qrMode =
    obj.qrMode === 'whatsapp' || obj.qrMode === 'sms' || obj.qrMode === 'menu'
      ? obj.qrMode
      : fallback.qrMode;

  return {
    hotelId: typeof obj.hotelId === 'string' && obj.hotelId.trim() ? obj.hotelId.trim().slice(0, 64) : fallback.hotelId,
    name: sanitizeString(obj.name, fallback.name, 120),
    tagline: sanitizeString(obj.tagline, fallback.tagline, 180),
    address: sanitizeString(obj.address, fallback.address, 220),
    phone: sanitizeString(obj.phone, fallback.phone, 30),
    whatsappNumber: String(obj.whatsappNumber ?? fallback.whatsappNumber)
      .replace(/[^\d+]/g, '')
      .slice(0, 20),
    qrMode,
    publicAppUrl: sanitizeSafeUrl(obj.publicAppUrl, '').replace(/\/+$/, ''),
    gstin: sanitizeString(obj.gstin, '', 30),
    gstRate: sanitizeNumber(obj.gstRate, fallback.gstRate, 0, 28),
    upiId: sanitizeString(obj.upiId, fallback.upiId, 100),
    upiName: sanitizeString(obj.upiName, fallback.upiName, 100),
    currencySymbol: sanitizeString(obj.currencySymbol, fallback.currencySymbol, 6),
    heroImage: sanitizeSafeUrl(obj.heroImage, fallback.heroImage) || fallback.heroImage,
    googleSheetUrl: sanitizeSafeUrl(obj.googleSheetUrl ?? fallback.googleSheetUrl ?? '', ''),
    geofenceEnabled: parseBoolSetting(obj.geofenceEnabled, Boolean(fallback.geofenceEnabled)),
    restaurantLat: parseCoordOrNull(obj.restaurantLat, isValidLatitude, fallback.restaurantLat),
    restaurantLng: parseCoordOrNull(obj.restaurantLng, isValidLongitude, fallback.restaurantLng),
    geofenceRadiusMeters: clampGeofenceRadius(
      obj.geofenceRadiusMeters,
      fallback.geofenceRadiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS
    ),
  };
}

function validateArrayCollection<T>(
  collection: Exclude<JsonCollectionName, 'settings'>,
  raw: unknown
): T[] {
  if (!Array.isArray(raw)) {
    throw new Error(`${collection}.json must be a JSON array.`);
  }
  if (raw.length > MAX_RECORDS_PER_COLLECTION) {
    throw new Error(
      `${collection}.json exceeds the ${MAX_RECORDS_PER_COLLECTION} record limit.`
    );
  }
  const cleaned = stripUnsafeKeys(raw);

  if (collection === 'menu') {
    return (cleaned as Record<string, unknown>[]).map((item, idx) => {
      if (!item || typeof item !== 'object') {
        throw new Error(`Invalid menu item at index ${idx}.`);
      }
      const next: MenuItem = {
        id: sanitizeString(item.id, `item-${Date.now()}-${idx}`, 60),
        hotelId: typeof item.hotelId === 'string' ? item.hotelId.slice(0, 64) : undefined,
        name: sanitizeString(item.name, `Dish ${idx + 1}`, 100),
        category: sanitizeString(item.category, 'Main Course', 60),
        price: Math.round(sanitizeNumber(item.price, 100, 1, 500_000)),
        isVeg: item.isVeg !== false,
        isChefSpecial: Boolean(item.isChefSpecial),
        inStock: item.inStock !== false,
        description: sanitizeString(item.description, '', 240),
        deleted: Boolean(item.deleted),
        deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt.slice(0, 40) : undefined,
      };
      const safeImage = sanitizeSafeUrl(item.image, '');
      if (safeImage) next.image = safeImage;
      return next;
    }) as unknown as T[];
  }

  if (collection === 'tables') {
    return (cleaned as Record<string, unknown>[]).map((t, idx) => {
      if (!t || typeof t !== 'object') {
        throw new Error(`Invalid table entry at index ${idx}.`);
      }
      const status =
        t.status === 'available' || t.status === 'occupied' || t.status === 'new_order'
          ? t.status
          : 'available';
      const zone = t.zone === 'lounge' ? 'lounge' : 'dining';
      const pin = typeof t.pin === 'string' && /^\d{3}$/.test(t.pin) ? t.pin : null;
      const entry: TableEntity = {
        id: sanitizeString(t.id, `table-${idx + 1}`, 60),
        number: Math.round(sanitizeNumber(t.number, idx + 1, 1, 999)),
        name: sanitizeString(t.name, `Table ${idx + 1}`, 60),
        zone,
        capacity: Math.round(sanitizeNumber(t.capacity, 4, 1, 60)),
        baseCharge: Math.round(sanitizeNumber(t.baseCharge, 0, 0, 500_000)),
        status,
        pin,
        sessionStartedAt: typeof t.sessionStartedAt === 'string' ? t.sessionStartedAt.slice(0, 40) : null,
      };
      if (typeof t.customerName === 'string' && t.customerName.trim()) {
        entry.customerName = t.customerName.trim().slice(0, 60);
      }
      if (typeof t.customerPhone === 'string' && t.customerPhone.trim()) {
        entry.customerPhone = t.customerPhone.trim().slice(0, 20);
      }
      return entry;
    }) as unknown as T[];
  }

  for (let i = 0; i < cleaned.length; i += 1) {
    const entry = cleaned[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Invalid object in ${collection}.json at index ${i}.`);
    }
  }

  return cleaned as T[];
}

export class JsonDatabase {
  private readonly dataRoot: string;
  private readonly dbDir: string;
  private readonly backupsDir: string;
  private readonly legacyStorePath: string;
  private readonly combinedDbPath: string;
  private readonly displayDirectory: string;
  private lastSavedAt: string = new Date().toISOString();

  constructor(baseDir: string, relativeDbDir = 'data/json-db', allowLegacyMigration = true) {
    const resolvedBase = path.resolve(baseDir);
    this.dataRoot = path.resolve(resolvedBase, 'data');
    this.dbDir = path.resolve(resolvedBase, relativeDbDir);
    if (!this.dbDir.startsWith(this.dataRoot + path.sep) && this.dbDir !== this.dataRoot) {
      throw new Error('Invalid JSON database directory path');
    }
    this.backupsDir = path.resolve(this.dbDir, 'backups');
    this.legacyStorePath = allowLegacyMigration ? path.join(this.dataRoot, 'store.json') : '';
    this.combinedDbPath = path.join(this.dbDir, 'database.json');
    this.displayDirectory = relativeDbDir.endsWith('/') ? relativeDbDir : `${relativeDbDir}/`;
    this.ensureDirectories();
  }

  private ensureDirectories(): void {
    fs.mkdirSync(this.dbDir, { recursive: true });
    fs.mkdirSync(this.backupsDir, { recursive: true });
  }

  private getCollectionPath(collection: JsonCollectionName): string {
    if (!isValidCollectionName(collection)) {
      throw new Error('Unknown collection name');
    }
    const resolved = path.resolve(this.dbDir, `${collection}.json`);
    if (!resolved.startsWith(this.dbDir + path.sep)) {
      throw new Error('Invalid collection path');
    }
    return resolved;
  }

  /** Atomic JSON write using temporary file + rename so files never corrupt mid-write. */
  private writeJsonAtomic(filePath: string, payload: unknown): void {
    const tempPath = `${filePath}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8');
    fs.renameSync(tempPath, filePath);
  }

  public load(seedFactory: () => AppState): AppState {
    this.ensureDirectories();
    const fallback = seedFactory();

    // 1. Try loading structured per-collection JSON files from data/json-db/*.json
    const hasCollectionFiles = fs.existsSync(this.getCollectionPath('settings')) &&
      fs.existsSync(this.getCollectionPath('tables')) &&
      fs.existsSync(this.getCollectionPath('menu'));

    if (hasCollectionFiles) {
      try {
        const readCol = <T,>(name: JsonCollectionName, def: T): T => {
          const filePath = this.getCollectionPath(name);
          if (!fs.existsSync(filePath)) return def;
          const raw = fs.readFileSync(filePath, 'utf-8');
          return stripUnsafeKeys(JSON.parse(raw) as T);
        };

        const loaded: AppState = {
          settings: validateSettings(readCol('settings', fallback.settings), fallback.settings),
          tables: readCol<TableEntity[]>('tables', fallback.tables),
          menu: readCol<MenuItem[]>('menu', fallback.menu),
          orders: readCol<Order[]>('orders', fallback.orders),
          bills: readCol<Bill[]>('bills', fallback.bills),
          staff: readCol<StaffMember[]>('staff', fallback.staff),
          offers: readCol<Offer[]>('offers', fallback.offers),
          customers: readCol<CustomerRecord[]>('customers', fallback.customers),
          messages: readCol<TableMessage[]>('messages', fallback.messages),
        };
        const stats = fs.statSync(this.getCollectionPath('settings'));
        this.lastSavedAt = stats.mtime.toISOString();
        return loaded;
      } catch (err) {
        console.warn('Could not read data/json-db files, falling back:', err);
      }
    }

    // 2. Migrate seamlessly from legacy data/store.json if present
    if (this.legacyStorePath && fs.existsSync(this.legacyStorePath)) {
      try {
        const raw = fs.readFileSync(this.legacyStorePath, 'utf-8');
        const parsed = stripUnsafeKeys(JSON.parse(raw) as Partial<AppState>);
        if (parsed && Array.isArray(parsed.tables) && Array.isArray(parsed.menu)) {
          const migrated: AppState = {
            settings: validateSettings(parsed.settings ?? fallback.settings, fallback.settings),
            tables: parsed.tables,
            menu: parsed.menu,
            orders: Array.isArray(parsed.orders) ? parsed.orders : fallback.orders,
            bills: Array.isArray(parsed.bills) ? parsed.bills : fallback.bills,
            staff: Array.isArray(parsed.staff) ? parsed.staff : fallback.staff,
            offers: Array.isArray(parsed.offers) ? parsed.offers : fallback.offers,
            customers: Array.isArray(parsed.customers) ? parsed.customers : fallback.customers,
            messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          };
          this.saveAll(migrated);
          return migrated;
        }
      } catch (err) {
        console.warn('Could not migrate legacy store.json:', err);
      }
    }

    // 3. First boot: initialize fresh JSON database files
    this.saveAll(fallback);
    return fallback;
  }

  public saveAll(state: AppState): void {
    this.ensureDirectories();
    for (const collection of JSON_COLLECTIONS) {
      this.writeJsonAtomic(this.getCollectionPath(collection), state[collection]);
    }
    this.writeJsonAtomic(this.combinedDbPath, {
      _meta: {
        engine: 'DineQR JSON Database',
        version: '1.0',
        exportedAt: new Date().toISOString(),
      },
      ...state,
    });
    this.lastSavedAt = new Date().toISOString();
  }

  public updateCollection(
    currentState: AppState,
    collection: JsonCollectionName,
    rawData: unknown
  ): AppState {
    if (!isValidCollectionName(collection)) {
      throw new Error('Invalid collection name.');
    }

    const nextState: AppState = { ...currentState };
    if (collection === 'settings') {
      nextState.settings = validateSettings(rawData, currentState.settings);
    } else {
      (nextState as unknown as Record<string, unknown>)[collection] = validateArrayCollection(
        collection,
        rawData
      );
    }
    this.saveAll(nextState);
    return nextState;
  }

  public importDatabase(currentState: AppState, rawPayload: unknown): AppState {
    if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
      throw new Error('Imported JSON must be a valid database object.');
    }
    const obj = stripUnsafeKeys(rawPayload as Record<string, unknown>);

    // Create an automatic safety backup before overwriting
    this.createBackup(currentState, 'pre-import');

    const nextState: AppState = {
      settings: obj.settings
        ? validateSettings(obj.settings, currentState.settings)
        : currentState.settings,
      tables: obj.tables
        ? validateArrayCollection<TableEntity>('tables', obj.tables)
        : currentState.tables,
      menu: obj.menu
        ? validateArrayCollection<MenuItem>('menu', obj.menu)
        : currentState.menu,
      orders: obj.orders
        ? validateArrayCollection<Order>('orders', obj.orders)
        : currentState.orders,
      bills: obj.bills
        ? validateArrayCollection<Bill>('bills', obj.bills)
        : currentState.bills,
      staff: obj.staff
        ? validateArrayCollection<StaffMember>('staff', obj.staff)
        : currentState.staff,
      offers: obj.offers
        ? validateArrayCollection<Offer>('offers', obj.offers)
        : currentState.offers,
      customers: obj.customers
        ? validateArrayCollection<CustomerRecord>('customers', obj.customers)
        : currentState.customers,
      messages: obj.messages
        ? validateArrayCollection<TableMessage>('messages', obj.messages)
        : currentState.messages,
    };

    this.saveAll(nextState);
    return nextState;
  }

  public createBackup(state: AppState, label = 'manual'): JsonBackupMeta {
    this.ensureDirectories();
    const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'manual';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `backup_${stamp}_${safeLabel}.json`;
    const filePath = path.resolve(this.backupsDir, fileName);
    if (!filePath.startsWith(this.backupsDir + path.sep)) {
      throw new Error('Invalid backup path.');
    }

    this.writeJsonAtomic(filePath, {
      _meta: {
        engine: 'DineQR JSON Database',
        version: '1.0',
        label: safeLabel,
        createdAt: new Date().toISOString(),
      },
      ...state,
    });

    this.pruneOldBackups();

    const stats = fs.statSync(filePath);
    return {
      fileName,
      label: safeLabel,
      sizeBytes: stats.size,
      createdAt: stats.mtime.toISOString(),
    };
  }

  public listBackups(): JsonBackupMeta[] {
    this.ensureDirectories();
    const files = fs
      .readdirSync(this.backupsDir)
      .filter((f) => SAFE_BACKUP_FILENAME.test(f));

    return files
      .map((fileName) => {
        const resolved = path.resolve(this.backupsDir, fileName);
        if (!resolved.startsWith(this.backupsDir + path.sep)) return null;
        const stats = fs.statSync(resolved);
        const parts = fileName.replace(/\.json$/, '').split('_');
        const label = parts[parts.length - 1] || 'snapshot';
        return {
          fileName,
          label,
          sizeBytes: stats.size,
          createdAt: stats.mtime.toISOString(),
        };
      })
      .filter((item): item is JsonBackupMeta => item !== null)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public restoreBackup(currentState: AppState, fileName: string): AppState {
    if (!SAFE_BACKUP_FILENAME.test(fileName)) {
      throw new Error('Invalid backup file name.');
    }
    const resolved = path.resolve(this.backupsDir, fileName);
    if (!resolved.startsWith(this.backupsDir + path.sep) || !fs.existsSync(resolved)) {
      throw new Error('Backup snapshot not found.');
    }
    const raw = fs.readFileSync(resolved, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return this.importDatabase(currentState, parsed);
  }

  private pruneOldBackups(): void {
    const backups = this.listBackups();
    if (backups.length <= MAX_BACKUPS_KEPT) return;
    for (const old of backups.slice(MAX_BACKUPS_KEPT)) {
      const resolved = path.resolve(this.backupsDir, old.fileName);
      if (resolved.startsWith(this.backupsDir + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    }
  }

  public getSummary(state: AppState): JsonDatabaseSummary {
    this.ensureDirectories();
    let totalRecords = 0;
    let totalSizeBytes = 0;

    const collections: JsonCollectionMeta[] = JSON_COLLECTIONS.map((name) => {
      const filePath = this.getCollectionPath(name);
      const data = state[name];
      const recordCount = Array.isArray(data) ? data.length : 1;
      totalRecords += recordCount;

      let sizeBytes = Buffer.byteLength(JSON.stringify(data, null, 2), 'utf-8');
      let updatedAt = this.lastSavedAt;
      if (fs.existsSync(filePath)) {
        const stats = fs.statSync(filePath);
        sizeBytes = stats.size;
        updatedAt = stats.mtime.toISOString();
      }
      totalSizeBytes += sizeBytes;

      return {
        name,
        fileName: `${name}.json`,
        recordCount,
        sizeBytes,
        updatedAt,
      };
    });

    return {
      engine: 'Structured JSON File Database',
      directory: this.displayDirectory,
      totalFiles: collections.length,
      totalRecords,
      totalSizeBytes,
      lastSavedAt: this.lastSavedAt,
      collections,
      backups: this.listBackups(),
    };
  }

  public async buildExcelBuffer(state: AppState): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'DineQR';
    workbook.created = new Date();

    const styleHeader = (sheet: ExcelJS.Worksheet) => {
      const headerRow = sheet.getRow(1);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEA580C' },
      };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
    };

    // 1. Settings
    const settingsSheet = workbook.addWorksheet('Settings');
    settingsSheet.columns = [
      { header: 'field', key: 'field', width: 24 },
      { header: 'value', key: 'value', width: 52 },
    ];
    for (const [field, value] of Object.entries(state.settings)) {
      settingsSheet.addRow({ field, value: value ?? '' });
    }
    styleHeader(settingsSheet);

    // 2. Tables
    const tablesSheet = workbook.addWorksheet('Tables');
    tablesSheet.columns = [
      { header: 'id', key: 'id', width: 16 },
      { header: 'number', key: 'number', width: 10 },
      { header: 'name', key: 'name', width: 18 },
      { header: 'zone', key: 'zone', width: 12 },
      { header: 'capacity', key: 'capacity', width: 10 },
      { header: 'baseCharge', key: 'baseCharge', width: 12 },
      { header: 'status', key: 'status', width: 14 },
      { header: 'pin', key: 'pin', width: 10 },
      { header: 'sessionStartedAt', key: 'sessionStartedAt', width: 26 },
      { header: 'customerName', key: 'customerName', width: 20 },
      { header: 'customerPhone', key: 'customerPhone', width: 16 },
    ];
    for (const t of state.tables) {
      tablesSheet.addRow({
        ...t,
        pin: t.pin ?? '',
        sessionStartedAt: t.sessionStartedAt ?? '',
        customerName: t.customerName ?? '',
        customerPhone: t.customerPhone ?? '',
      });
    }
    styleHeader(tablesSheet);

    // 3. Menu
    const menuSheet = workbook.addWorksheet('Menu');
    menuSheet.columns = [
      { header: 'id', key: 'id', width: 22 },
      { header: 'name', key: 'name', width: 26 },
      { header: 'category', key: 'category', width: 18 },
      { header: 'price', key: 'price', width: 10 },
      { header: 'isVeg', key: 'isVeg', width: 10 },
      { header: 'isChefSpecial', key: 'isChefSpecial', width: 14 },
      { header: 'inStock', key: 'inStock', width: 10 },
      { header: 'description', key: 'description', width: 42 },
      { header: 'image', key: 'image', width: 38 },
    ];
    for (const m of state.menu) {
      menuSheet.addRow({ ...m, image: m.image ?? '' });
    }
    styleHeader(menuSheet);

    // 4. Orders
    const ordersSheet = workbook.addWorksheet('Orders');
    ordersSheet.columns = [
      { header: 'id', key: 'id', width: 20 },
      { header: 'orderNumber', key: 'orderNumber', width: 14 },
      { header: 'tableId', key: 'tableId', width: 14 },
      { header: 'tableName', key: 'tableName', width: 16 },
      { header: 'orderType', key: 'orderType', width: 12 },
      { header: 'customerName', key: 'customerName', width: 20 },
      { header: 'customerPhone', key: 'customerPhone', width: 16 },
      { header: 'cookingInstructions', key: 'cookingInstructions', width: 28 },
      { header: 'itemsJson', key: 'itemsJson', width: 48 },
      { header: 'subtotal', key: 'subtotal', width: 12 },
      { header: 'status', key: 'status', width: 12 },
      { header: 'createdAt', key: 'createdAt', width: 26 },
      { header: 'billed', key: 'billed', width: 10 },
    ];
    for (const o of state.orders) {
      ordersSheet.addRow({
        ...o,
        tableId: o.tableId ?? '',
        itemsJson: JSON.stringify(o.items),
      });
    }
    styleHeader(ordersSheet);

    // 5. Bills
    const billsSheet = workbook.addWorksheet('Bills');
    billsSheet.columns = [
      { header: 'id', key: 'id', width: 18 },
      { header: 'billNumber', key: 'billNumber', width: 14 },
      { header: 'tableId', key: 'tableId', width: 14 },
      { header: 'tableName', key: 'tableName', width: 16 },
      { header: 'orderType', key: 'orderType', width: 12 },
      { header: 'customerName', key: 'customerName', width: 20 },
      { header: 'customerPhone', key: 'customerPhone', width: 16 },
      { header: 'itemsJson', key: 'itemsJson', width: 48 },
      { header: 'subtotal', key: 'subtotal', width: 12 },
      { header: 'discountType', key: 'discountType', width: 14 },
      { header: 'discountValue', key: 'discountValue', width: 14 },
      { header: 'discountAmount', key: 'discountAmount', width: 14 },
      { header: 'extraChargeLabel', key: 'extraChargeLabel', width: 18 },
      { header: 'extraChargeAmount', key: 'extraChargeAmount', width: 16 },
      { header: 'taxAmount', key: 'taxAmount', width: 12 },
      { header: 'grandTotal', key: 'grandTotal', width: 12 },
      { header: 'paymentMethod', key: 'paymentMethod', width: 14 },
      { header: 'includeUpiQr', key: 'includeUpiQr', width: 12 },
      { header: 'settledAt', key: 'settledAt', width: 26 },
    ];
    for (const b of state.bills) {
      billsSheet.addRow({
        ...b,
        tableId: b.tableId ?? '',
        itemsJson: JSON.stringify(b.items),
      });
    }
    styleHeader(billsSheet);

    // 6. Customers
    const customersSheet = workbook.addWorksheet('Customers');
    customersSheet.columns = [
      { header: 'id', key: 'id', width: 18 },
      { header: 'name', key: 'name', width: 22 },
      { header: 'phone', key: 'phone', width: 18 },
      { header: 'visits', key: 'visits', width: 10 },
      { header: 'totalSpent', key: 'totalSpent', width: 14 },
      { header: 'lastVisit', key: 'lastVisit', width: 26 },
    ];
    for (const c of state.customers) {
      customersSheet.addRow(c);
    }
    styleHeader(customersSheet);

    // 7. Staff
    const staffSheet = workbook.addWorksheet('Staff');
    staffSheet.columns = [
      { header: 'id', key: 'id', width: 14 },
      { header: 'name', key: 'name', width: 22 },
      { header: 'role', key: 'role', width: 14 },
      { header: 'phone', key: 'phone', width: 16 },
      { header: 'shift', key: 'shift', width: 24 },
      { header: 'checkedIn', key: 'checkedIn', width: 12 },
      { header: 'lastCheckIn', key: 'lastCheckIn', width: 26 },
      { header: 'salary', key: 'salary', width: 12 },
    ];
    for (const s of state.staff) {
      staffSheet.addRow({ ...s, lastCheckIn: s.lastCheckIn ?? '' });
    }
    styleHeader(staffSheet);

    // 8. Offers
    const offersSheet = workbook.addWorksheet('Offers');
    offersSheet.columns = [
      { header: 'id', key: 'id', width: 16 },
      { header: 'code', key: 'code', width: 16 },
      { header: 'title', key: 'title', width: 28 },
      { header: 'description', key: 'description', width: 40 },
      { header: 'discountType', key: 'discountType', width: 14 },
      { header: 'value', key: 'value', width: 10 },
      { header: 'minOrder', key: 'minOrder', width: 12 },
      { header: 'active', key: 'active', width: 10 },
    ];
    for (const o of state.offers) {
      offersSheet.addRow(o);
    }
    styleHeader(offersSheet);

    // 9. Messages
    const messagesSheet = workbook.addWorksheet('Messages');
    messagesSheet.columns = [
      { header: 'id', key: 'id', width: 20 },
      { header: 'tableId', key: 'tableId', width: 14 },
      { header: 'tableName', key: 'tableName', width: 16 },
      { header: 'type', key: 'type', width: 16 },
      { header: 'senderName', key: 'senderName', width: 20 },
      { header: 'text', key: 'text', width: 48 },
      { header: 'createdAt', key: 'createdAt', width: 26 },
      { header: 'read', key: 'read', width: 10 },
    ];
    for (const msg of state.messages) {
      messagesSheet.addRow({ ...msg, tableId: msg.tableId ?? '' });
    }
    styleHeader(messagesSheet);

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }

  public async importExcelBuffer(
    currentState: AppState,
    buffer: Buffer
  ): Promise<AppState> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const readSheetRows = (sheetName: string): Record<string, unknown>[] | null => {
      const sheet =
        workbook.getWorksheet(sheetName) ||
        workbook.worksheets.find((ws) => ws.name.toLowerCase() === sheetName.toLowerCase());
      if (!sheet || sheet.rowCount < 1) return null;

      const headerRow = sheet.getRow(1);
      const headers: string[] = [];
      headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        headers[colNumber] = String(cell.value ?? '').trim();
      });
      if (headers.filter(Boolean).length === 0) return null;

      const rows: Record<string, unknown>[] = [];
      for (let r = 2; r <= sheet.rowCount && rows.length < MAX_RECORDS_PER_COLLECTION; r += 1) {
        const row = sheet.getRow(r);
        const obj: Record<string, unknown> = {};
        let hasValue = false;
        headers.forEach((key, colNumber) => {
          if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') return;
          const cellVal = row.getCell(colNumber).value;
          const normalized =
            cellVal && typeof cellVal === 'object' && 'result' in cellVal
              ? (cellVal as { result?: unknown }).result
              : cellVal && typeof cellVal === 'object' && 'text' in cellVal
                ? (cellVal as { text?: unknown }).text
                : cellVal;
          if (normalized !== null && normalized !== undefined && String(normalized).trim() !== '') {
            hasValue = true;
          }
          obj[key] = normalized ?? '';
        });
        if (hasValue) rows.push(obj);
      }
      return rows;
    };

    const toBool = (v: unknown, def = false): boolean => {
      if (typeof v === 'boolean') return v;
      const s = String(v ?? '').trim().toLowerCase();
      if (s === 'true' || s === 'yes' || s === '1') return true;
      if (s === 'false' || s === 'no' || s === '0') return false;
      return def;
    };

    const parseItemsJson = (v: unknown) => {
      if (Array.isArray(v)) return v;
      try {
        const parsed = JSON.parse(String(v || '[]'));
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    };

    const payload: Record<string, unknown> = {};
    let matchedSheets = 0;

    const settingsRows = readSheetRows('Settings');
    if (settingsRows && settingsRows.length > 0) {
      matchedSheets += 1;
      const settingsObj: Record<string, unknown> = {};
      for (const row of settingsRows) {
        const key = String(row.field ?? '').trim();
        if (key && key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
          settingsObj[key] = row.value;
        }
      }
      payload.settings = settingsObj;
    }

    const tablesRows = readSheetRows('Tables');
    if (tablesRows) {
      matchedSheets += 1;
      payload.tables = tablesRows.map((r) => ({
        id: String(r.id || ''),
        number: Number(r.number) || 1,
        name: String(r.name || ''),
        zone: r.zone === 'lounge' ? 'lounge' : 'dining',
        capacity: Number(r.capacity) || 4,
        baseCharge: Number(r.baseCharge) || 0,
        status: r.status || 'available',
        pin: String(r.pin || '').trim() || null,
        sessionStartedAt: String(r.sessionStartedAt || '').trim() || null,
        customerName: String(r.customerName || '').trim() || undefined,
        customerPhone: String(r.customerPhone || '').trim() || undefined,
      }));
    }

    const menuRows = readSheetRows('Menu');
    if (menuRows) {
      matchedSheets += 1;
      payload.menu = menuRows.map((r) => ({
        id: String(r.id || ''),
        name: String(r.name || ''),
        category: String(r.category || 'Main Course'),
        price: Number(r.price) || 100,
        isVeg: toBool(r.isVeg, true),
        isChefSpecial: toBool(r.isChefSpecial, false),
        inStock: toBool(r.inStock, true),
        description: String(r.description || ''),
        image: String(r.image || '').trim() || undefined,
      }));
    }

    const ordersRows = readSheetRows('Orders');
    if (ordersRows) {
      matchedSheets += 1;
      payload.orders = ordersRows.map((r) => ({
        id: String(r.id || `ord-${Date.now()}`),
        orderNumber: String(r.orderNumber || 'KOT-1000'),
        tableId: String(r.tableId || '').trim() || null,
        tableName: String(r.tableName || 'Table'),
        orderType: r.orderType === 'takeaway' ? 'takeaway' : 'dine_in',
        customerName: String(r.customerName || 'Guest'),
        customerPhone: String(r.customerPhone || ''),
        cookingInstructions: String(r.cookingInstructions || ''),
        items: parseItemsJson(r.itemsJson),
        subtotal: Number(r.subtotal) || 0,
        status: String(r.status || 'new'),
        createdAt: String(r.createdAt || new Date().toISOString()),
        billed: toBool(r.billed, false),
      }));
    }

    const billsRows = readSheetRows('Bills');
    if (billsRows) {
      matchedSheets += 1;
      payload.bills = billsRows.map((r) => ({
        id: String(r.id || `bill-${Date.now()}`),
        billNumber: String(r.billNumber || 'INV-2600'),
        tableId: String(r.tableId || '').trim() || null,
        tableName: String(r.tableName || 'Table'),
        orderType: r.orderType === 'takeaway' ? 'takeaway' : 'dine_in',
        customerName: String(r.customerName || 'Walk-in Guest'),
        customerPhone: String(r.customerPhone || ''),
        items: parseItemsJson(r.itemsJson),
        subtotal: Number(r.subtotal) || 0,
        discountType: r.discountType === 'percent' ? 'percent' : 'amount',
        discountValue: Number(r.discountValue) || 0,
        discountAmount: Number(r.discountAmount) || 0,
        extraChargeLabel: String(r.extraChargeLabel || ''),
        extraChargeAmount: Number(r.extraChargeAmount) || 0,
        taxAmount: Number(r.taxAmount) || 0,
        grandTotal: Number(r.grandTotal) || 0,
        paymentMethod: String(r.paymentMethod || 'UPI'),
        includeUpiQr: toBool(r.includeUpiQr, true),
        settledAt: String(r.settledAt || new Date().toISOString()),
      }));
    }

    const customersRows = readSheetRows('Customers');
    if (customersRows) {
      matchedSheets += 1;
      payload.customers = customersRows.map((r) => ({
        id: String(r.id || `cust-${Date.now()}`),
        name: String(r.name || 'Guest'),
        phone: String(r.phone || ''),
        visits: Number(r.visits) || 1,
        totalSpent: Number(r.totalSpent) || 0,
        lastVisit: String(r.lastVisit || new Date().toISOString()),
      }));
    }

    const staffRows = readSheetRows('Staff');
    if (staffRows) {
      matchedSheets += 1;
      payload.staff = staffRows.map((r) => ({
        id: String(r.id || `st-${Date.now()}`),
        name: String(r.name || 'Staff'),
        role: String(r.role || 'Waiter'),
        phone: String(r.phone || ''),
        shift: String(r.shift || 'Full Day'),
        checkedIn: toBool(r.checkedIn, false),
        lastCheckIn: String(r.lastCheckIn || '').trim() || null,
        salary: Number(r.salary) || 0,
      }));
    }

    const offersRows = readSheetRows('Offers');
    if (offersRows) {
      matchedSheets += 1;
      payload.offers = offersRows.map((r) => ({
        id: String(r.id || `off-${Date.now()}`),
        code: String(r.code || 'OFFER').toUpperCase(),
        title: String(r.title || 'Offer'),
        description: String(r.description || ''),
        discountType: r.discountType === 'amount' ? 'amount' : 'percent',
        value: Number(r.value) || 10,
        minOrder: Number(r.minOrder) || 0,
        active: toBool(r.active, true),
      }));
    }

    const messagesRows = readSheetRows('Messages');
    if (messagesRows) {
      matchedSheets += 1;
      payload.messages = messagesRows.map((r) => ({
        id: String(r.id || `msg-${Date.now()}`),
        tableId: String(r.tableId || '').trim() || null,
        tableName: String(r.tableName || 'Guest'),
        type: String(r.type || 'guest_message'),
        senderName: String(r.senderName || 'Guest'),
        text: String(r.text || ''),
        createdAt: String(r.createdAt || new Date().toISOString()),
        read: toBool(r.read, true),
      }));
    }

    if (matchedSheets === 0) {
      throw new Error(
        'No recognized database sheets found (expected tabs like Tables, Menu, Orders, Bills, Settings).'
      );
    }

    return this.importDatabase(currentState, payload);
  }
}
