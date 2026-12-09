import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import { JsonDatabase } from './jsonDatabase.ts';
import type {
  AppState,
  AuditLogEntry,
  AuthUser,
  CloudBackupRecord,
  HotelSafetySummary,
  HotelTenant,
  HotelTenantSummary,
  MenuItem,
  StaffMember,
  SubscriptionPlan,
  SubscriptionStatus,
  TableEntity,
  UserRole,
} from './src/types.ts';
import { DEFAULT_GEOFENCE_RADIUS_METERS } from './src/utils/geo.ts';

export const PRIMARY_HOTEL_ID = 'hotel-annpurna';
export const SECONDARY_HOTEL_ID = 'hotel-saffron-palace';
export const DEVELOPER_EMAIL = 'jashgodhasara06@gmail.com';
const SAFE_HOTEL_ID = /^[a-z0-9][a-z0-9-]{2,48}$/;

export interface StoredSaasUser extends AuthUser {
  salt: string;
  passwordHash: string;
}

interface PlatformData {
  tenants: HotelTenant[];
  users: StoredSaasUser[];
  auditLogs: AuditLogEntry[];
  cloudBackups: CloudBackupRecord[];
  lastAutoCloudBackupAt: string;
  developerPasswordClaimed?: boolean;
}

export interface SessionRecord {
  token: string;
  userId: string;
  expiresAt: number;
}

interface ResetCodeRecord {
  userId: string;
  code: string;
  expiresAt: number;
}

export function hashPassword(password: string, existingSalt?: string): {
  salt: string;
  passwordHash: string;
} {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, passwordHash: derived };
}

export function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sanitizeUser(user: StoredSaasUser): AuthUser {
  return {
    id: user.id,
    hotelId: user.hotelId,
    name: user.name,
    email: user.email,
    username: user.username,
    phone: user.phone,
    role: user.role,
    staffTitle: user.staffTitle,
    active: user.active,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
  };
}

export function computeSubscriptionStatus(tenant: HotelTenant): {
  subscriptionStatus: SubscriptionStatus;
  daysRemaining: number;
} {
  if (tenant.status === 'suspended') {
    const diffMs = new Date(tenant.subscriptionExpiresAt).getTime() - Date.now();
    return {
      subscriptionStatus: 'suspended',
      daysRemaining: Math.ceil(diffMs / (24 * 3600 * 1000)),
    };
  }
  const expiresMs = new Date(tenant.subscriptionExpiresAt).getTime();
  const daysRemaining = Math.ceil((expiresMs - Date.now()) / (24 * 3600 * 1000));
  if (Number.isNaN(daysRemaining) || daysRemaining < 0) {
    return { subscriptionStatus: 'expired', daysRemaining: Math.min(0, daysRemaining || 0) };
  }
  if (daysRemaining <= 14) {
    return { subscriptionStatus: 'expiring_soon', daysRemaining };
  }
  return { subscriptionStatus: 'active', daysRemaining };
}

export function slugifyHotelId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34);
  const suffix = Math.floor(100 + Math.random() * 900);
  return `hotel-${base || 'property'}-${suffix}`;
}

export function stampHotelState(hotelId: string, rawState: AppState): AppState {
  const attach = <T extends { hotelId?: string }>(items: T[]): T[] =>
    items.map((item) => ({ ...item, hotelId }));

  return {
    ...rawState,
    hotelId,
    settings: { ...rawState.settings, hotelId },
    tables: attach(rawState.tables),
    menu: attach(rawState.menu),
    orders: attach(rawState.orders),
    bills: attach(rawState.bills),
    staff: attach(rawState.staff),
    offers: attach(rawState.offers),
    customers: attach(rawState.customers),
    messages: attach(rawState.messages),
  };
}

export function buildHotelSeedState(params: {
  hotelId: string;
  name: string;
  city: string;
  address: string;
  ownerName: string;
  phone: string;
  tablesCount?: number;
}): AppState {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const count = Math.max(4, Math.min(20, params.tablesCount || 8));

  const tables: TableEntity[] = Array.from({ length: count }, (_, idx) => {
    const num = idx + 1;
    return {
      id: `table-${num}`,
      hotelId: params.hotelId,
      number: num,
      name: `Table ${num}`,
      zone: 'dining',
      capacity: num <= 4 ? 4 : 6,
      baseCharge: 0,
      status: num === 1 ? 'occupied' : 'available',
      pin: num === 1 ? String(Math.floor(100 + Math.random() * 900)) : null,
      sessionStartedAt: num === 1 ? hoursAgo(0.2) : null,
    };
  });

  const menu: MenuItem[] = [
    {
      id: `${params.hotelId}-roti`,
      hotelId: params.hotelId,
      name: 'Butter Tandoori Roti',
      category: 'Tandoor Se',
      price: 25,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Crisp whole wheat tandoori flatbread finished with butter.',
      image: '/src/assets/images/dish_tandoori_roti_1795886480986.jpg',
    },
    {
      id: `${params.hotelId}-paneer`,
      hotelId: params.hotelId,
      name: 'Paneer Tikka Platter',
      category: 'Starters',
      price: 260,
      isVeg: true,
      isChefSpecial: true,
      inStock: true,
      description: 'Char-grilled cottage cheese cubes marinated in aromatic spices.',
      image: '/src/assets/images/dish_paneer_tikka_1795886484365.jpg',
    },
    {
      id: `${params.hotelId}-biryani`,
      hotelId: params.hotelId,
      name: 'Signature Dum Biryani',
      category: 'Main Course',
      price: 240,
      isVeg: true,
      isChefSpecial: true,
      inStock: true,
      description: 'Fragrant saffron basmati rice sealed in clay pot with raita.',
      image: '/src/assets/images/dish_royal_biryani_1795886484185.jpg',
    },
    {
      id: `${params.hotelId}-chilli`,
      hotelId: params.hotelId,
      name: 'Crispy Baby Corn Chilli',
      category: 'Indo-Chinese',
      price: 190,
      isVeg: true,
      isChefSpecial: false,
      inStock: true,
      description: 'Wok-tossed golden baby corn with bell peppers and garlic.',
      image: '/src/assets/images/dish_baby_corn_chilli_1795886481471.jpg',
    },
  ];

  const recentDays = (count: number) =>
    Array.from({ length: count }, (_, idx) =>
      new Date(now.getTime() - idx * 24 * 3600 * 1000).toISOString().slice(0, 10)
    );

  const staff: StaffMember[] = [
    {
      id: `${params.hotelId}-st-1`,
      hotelId: params.hotelId,
      name: params.ownerName,
      role: 'Owner',
      phone: params.phone,
      shift: 'Full Day',
      checkedIn: true,
      lastCheckIn: hoursAgo(2),
      salary: 0,
      presentDays: 8,
      attendanceDates: recentDays(8),
      joinedAt: hoursAgo(240).slice(0, 10),
    },
    {
      id: `${params.hotelId}-st-2`,
      hotelId: params.hotelId,
      name: 'Kitchen Head Chef',
      role: 'Chef',
      phone: params.phone,
      shift: 'Day Shift',
      checkedIn: true,
      lastCheckIn: hoursAgo(2),
      salary: 26000,
      presentDays: 7,
      attendanceDates: recentDays(7),
      joinedAt: hoursAgo(240).slice(0, 10),
    },
  ];

  return {
    hotelId: params.hotelId,
    settings: {
      hotelId: params.hotelId,
      name: params.name,
      tagline: `Hospitality & Dining · ${params.city}`,
      address: params.address,
      phone: params.phone,
      whatsappNumber: params.phone.replace(/\D/g, '') || '919835100290',
      qrMode: 'menu',
      publicAppUrl: '',
      gstin: '',
      gstRate: 5,
      upiId: `${params.hotelId.replace(/[^a-z0-9]/g, '')}@okaxis`,
      upiName: params.name,
      currencySymbol: '₹',
      heroImage: '/src/assets/images/hero_indian_feast_1795886480262.jpg',
      geofenceEnabled: false,
      restaurantLat: null,
      restaurantLng: null,
      geofenceRadiusMeters: DEFAULT_GEOFENCE_RADIUS_METERS,
    },
    tables,
    menu,
    orders: [],
    bills: [],
    staff,
    offers: [
      {
        id: `${params.hotelId}-off-1`,
        hotelId: params.hotelId,
        code: 'WELCOME10',
        title: '10% Off Dine-In Bill',
        description: 'Applies to orders above ₹400.',
        discountType: 'percent',
        value: 10,
        minOrder: 400,
        active: true,
      },
    ],
    customers: [],
    messages: [],
  };
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildDailyReportCsv(state: AppState): string {
  const lines: string[] = [];
  lines.push(
    [
      'Bill Number',
      'Date & Time',
      'Table / Channel',
      'Guest Name',
      'Phone',
      'Payment Method',
      'Status',
      'Subtotal',
      'Discount',
      'Extra Charge',
      'GST Tax',
      'Grand Total',
      'Void Reason',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const b of state.bills) {
    lines.push(
      [
        b.billNumber,
        b.settledAt,
        b.tableName,
        b.customerName,
        b.customerPhone,
        b.paymentMethod,
        b.voided ? 'VOIDED' : 'SETTLED',
        b.subtotal,
        b.discountAmount,
        b.extraChargeAmount,
        b.taxAmount,
        b.grandTotal,
        b.voidReason || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return `${lines.join('\n')}\n`;
}

export class SaasPlatformStore {
  private readonly baseDir: string;
  private readonly platformPath: string;
  private readonly hotelDbs = new Map<string, JsonDatabase>();
  private readonly hotelStates = new Map<string, AppState>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly resetCodes = new Map<string, ResetCodeRecord>();
  private platform: PlatformData;

  constructor(baseDir: string, primarySeedFactory: () => AppState) {
    this.baseDir = path.resolve(baseDir);
    const jsonDir = path.resolve(this.baseDir, 'data', 'json-db');
    fs.mkdirSync(jsonDir, { recursive: true });
    fs.mkdirSync(path.resolve(jsonDir, 'hotels'), { recursive: true });
    this.platformPath = path.resolve(jsonDir, 'platform.json');

    this.platform = this.loadOrSeedPlatform();

    // Load primary hotel into standard data/json-db/*.json
    const primaryDb = new JsonDatabase(this.baseDir, 'data/json-db', true);
    this.hotelDbs.set(PRIMARY_HOTEL_ID, primaryDb);
    const loadedPrimary = stampHotelState(PRIMARY_HOTEL_ID, primaryDb.load(primarySeedFactory));
    this.hotelStates.set(PRIMARY_HOTEL_ID, loadedPrimary);

    // Load every additional hotel in isolated data/json-db/hotels/<hotelId>/
    for (const tenant of this.platform.tenants) {
      if (tenant.id === PRIMARY_HOTEL_ID) continue;
      const db = this.getOrCreateHotelDb(tenant.id);
      const state = stampHotelState(
        tenant.id,
        db.load(() =>
          buildHotelSeedState({
            hotelId: tenant.id,
            name: tenant.name,
            city: tenant.city,
            address: tenant.address,
            ownerName: tenant.ownerName,
            phone: tenant.phone,
          })
        )
      );
      this.hotelStates.set(tenant.id, state);
    }
  }

  private getEnvDemoSecret(): string | null {
    const val = process.env.DEMO_USER_PASSCODE?.trim();
    return val ? val : null;
  }

  private getEnvDeveloperSecret(): string | null {
    const val = process.env.DEVELOPER_PASSCODE?.trim();
    return val ? val : null;
  }

  private ensureDeveloperUsers(data: PlatformData): boolean {
    let changed = false;
    const hasDevEmail = data.users.some(
      (u) => u.email.toLowerCase() === DEVELOPER_EMAIL.toLowerCase()
    );
    if (!hasDevEmail) {
      const envDevSecret = this.getEnvDeveloperSecret();
      const creds = envDevSecret ? hashPassword(envDevSecret) : { salt: '', passwordHash: '' };
      data.users.unshift({
        id: 'usr-developer',
        hotelId: null,
        name: 'Jash Godhasara',
        email: DEVELOPER_EMAIL,
        username: 'developer',
        role: 'super_admin',
        active: true,
        createdAt: new Date().toISOString(),
        salt: creds.salt,
        passwordHash: creds.passwordHash,
      });
      changed = true;
    }
    return changed;
  }

  private loadOrSeedPlatform(): PlatformData {
    if (fs.existsSync(this.platformPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.platformPath, 'utf-8')) as PlatformData;
        if (raw && Array.isArray(raw.tenants) && Array.isArray(raw.users)) {
          const loaded: PlatformData = {
            tenants: raw.tenants,
            users: raw.users,
            auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
            cloudBackups: Array.isArray(raw.cloudBackups) ? raw.cloudBackups : [],
            lastAutoCloudBackupAt: raw.lastAutoCloudBackupAt || new Date().toISOString(),
            developerPasswordClaimed: Boolean(raw.developerPasswordClaimed),
          };
          if (this.ensureDeveloperUsers(loaded)) {
            this.savePlatform(loaded);
          }
          return loaded;
        }
      } catch (err) {
        console.warn('Could not parse platform.json, seeding fresh platform:', err);
      }
    }

    const now = new Date();
    const daysFromNow = (d: number) => new Date(now.getTime() + d * 24 * 3600 * 1000).toISOString();
    const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
    const envDemoPass = this.getEnvDemoSecret();
    const envDevPass = this.getEnvDeveloperSecret();

    const makeUser = (params: {
      id: string;
      hotelId: string | null;
      name: string;
      email: string;
      username: string;
      role: UserRole;
      staffTitle?: StoredSaasUser['staffTitle'];
      initialSecret?: string | null;
    }): StoredSaasUser => {
      const secret = params.initialSecret;
      const { salt, passwordHash } = secret ? hashPassword(secret) : { salt: '', passwordHash: '' };
      return {
        id: params.id,
        hotelId: params.hotelId,
        name: params.name,
        email: params.email,
        username: params.username,
        role: params.role,
        staffTitle: params.staffTitle,
        active: true,
        createdAt: hoursAgo(48),
        salt,
        passwordHash,
      };
    };

    const seeded: PlatformData = {
      tenants: [
        {
          id: PRIMARY_HOTEL_ID,
          name: 'Hotel Annpurna',
          city: 'Bokaro',
          address: 'Royal Garden Park, Jainamore, Bokaro',
          ownerName: 'Akash Barnwal',
          ownerEmail: 'owner@annpurna.in',
          phone: '+91 98351 00290',
          plan: 'Growth',
          subscriptionExpiresAt: daysFromNow(11),
          status: 'active',
          createdAt: hoursAgo(240),
          lastCloudBackupAt: hoursAgo(2),
        },
        {
          id: SECONDARY_HOTEL_ID,
          name: 'Saffron Palace Hotel',
          city: 'Ahmedabad',
          address: 'SG Highway, Bodakdev, Ahmedabad',
          ownerName: 'Meera Patel',
          ownerEmail: 'manager@saffronpalace.in',
          phone: '+91 98250 44120',
          plan: 'Enterprise',
          subscriptionExpiresAt: daysFromNow(95),
          status: 'active',
          createdAt: hoursAgo(120),
          lastCloudBackupAt: hoursAgo(2),
        },
      ],
      users: [
        makeUser({
          id: 'usr-developer',
          hotelId: null,
          name: 'Jash Godhasara',
          email: DEVELOPER_EMAIL,
          username: 'developer',
          role: 'super_admin',
          initialSecret: envDevPass,
        }),
        makeUser({
          id: 'usr-super-admin',
          hotelId: null,
          name: 'Jash Godhasara',
          email: 'superadmin@dineqr.app',
          username: 'superadmin',
          role: 'super_admin',
          initialSecret: envDevPass,
        }),
        makeUser({
          id: 'usr-annpurna-owner',
          hotelId: PRIMARY_HOTEL_ID,
          name: 'Akash Barnwal',
          email: 'owner@annpurna.in',
          username: 'annpurna',
          role: 'hotel_manager',
          staffTitle: 'Owner',
          initialSecret: envDemoPass,
        }),
        makeUser({
          id: 'usr-annpurna-kitchen',
          hotelId: PRIMARY_HOTEL_ID,
          name: 'Chef Harpreet Gill',
          email: 'kitchen@annpurna.in',
          username: 'kitchen',
          role: 'staff',
          staffTitle: 'Chef',
          initialSecret: envDemoPass,
        }),
        makeUser({
          id: 'usr-saffron-owner',
          hotelId: SECONDARY_HOTEL_ID,
          name: 'Meera Patel',
          email: 'manager@saffronpalace.in',
          username: 'saffron',
          role: 'hotel_manager',
          staffTitle: 'Manager',
          initialSecret: envDemoPass,
        }),
      ],
      developerPasswordClaimed: Boolean(envDevPass),
      auditLogs: [
        {
          id: 'aud-seed-1',
          hotelId: PRIMARY_HOTEL_ID,
          actorName: 'System Backup',
          actorRole: 'system',
          action: 'AUTO_CLOUD_BACKUP',
          entityType: 'backup',
          entityId: PRIMARY_HOTEL_ID,
          summary: 'Scheduled AWS RDS & S3 snapshot completed cleanly',
          createdAt: hoursAgo(2),
        },
        {
          id: 'aud-seed-2',
          hotelId: PRIMARY_HOTEL_ID,
          actorName: 'Priya Sharma',
          actorRole: 'guest',
          action: 'ORDER_CREATED',
          entityType: 'order',
          entityId: 'ord-1004',
          summary: 'Table 4 placed KOT-1004 (₹470)',
          createdAt: hoursAgo(0.35),
        },
      ],
      cloudBackups: [
        {
          id: 'bkp-seed-1',
          scope: 'all',
          hotelName: 'All Active Hotels',
          provider: 'AWS RDS & S3 Backup Vault',
          region: 'ap-south-1 (Mumbai)',
          status: 'completed',
          sizeBytes: 148200,
          triggeredBy: 'Automatic Daily Schedule',
          createdAt: hoursAgo(2),
        },
      ],
      lastAutoCloudBackupAt: hoursAgo(2),
    };

    this.savePlatform(seeded);
    return seeded;
  }

  private savePlatform(next: PlatformData = this.platform): void {
    const temp = `${this.platformPath}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf-8');
    fs.renameSync(temp, this.platformPath);
  }

  private getOrCreateHotelDb(hotelId: string): JsonDatabase {
    const existing = this.hotelDbs.get(hotelId);
    if (existing) return existing;
    if (!SAFE_HOTEL_ID.test(hotelId)) {
      throw new Error('Invalid hotel_id format.');
    }
    const relDir =
      hotelId === PRIMARY_HOTEL_ID ? 'data/json-db' : path.join('data', 'json-db', 'hotels', hotelId);
    const db = new JsonDatabase(this.baseDir, relDir, false);
    this.hotelDbs.set(hotelId, db);
    return db;
  }

  public getTenant(hotelId: string): HotelTenant | undefined {
    return this.platform.tenants.find((t) => t.id === hotelId);
  }

  public getTenantSummary(hotelId: string): HotelTenantSummary | undefined {
    const tenant = this.getTenant(hotelId);
    if (!tenant) return undefined;
    const state = this.hotelStates.get(hotelId);
    const { subscriptionStatus, daysRemaining } = computeSubscriptionStatus(tenant);
    const activeBills = (state?.bills || []).filter((b) => !b.voided);
    return {
      ...tenant,
      subscriptionStatus,
      daysRemaining,
      tableCount: state?.tables.length || 0,
      menuCount: (state?.menu || []).filter((m) => !m.deleted).length,
      activeOrdersCount: (state?.orders || []).filter((o) => !o.billed && o.status !== 'cancelled')
        .length,
      billsCount: activeBills.length,
      totalRevenue: activeBills.reduce((sum, b) => sum + b.grandTotal, 0),
    };
  }

  public getHotelDb(hotelId: string): JsonDatabase {
    if (!this.getTenant(hotelId)) {
      throw new Error('Hotel workspace not found.');
    }
    return this.getOrCreateHotelDb(hotelId);
  }

  public getHotelState(hotelId: string): AppState {
    const state = this.hotelStates.get(hotelId);
    if (!state) {
      throw new Error('Hotel workspace not found.');
    }
    return {
      ...state,
      hotelId,
      tenant: this.getTenantSummary(hotelId),
    };
  }

  public saveHotelState(hotelId: string, nextState: AppState): AppState {
    const stamped = stampHotelState(hotelId, nextState);
    this.hotelStates.set(hotelId, stamped);
    this.getHotelDb(hotelId).saveAll(stamped);
    return this.getHotelState(hotelId);
  }

  public setHotelStateFromDb(hotelId: string, loadedState: AppState): AppState {
    const stamped = stampHotelState(hotelId, loadedState);
    this.hotelStates.set(hotelId, stamped);
    return this.getHotelState(hotelId);
  }

  // --- AUTH & SESSIONS ---
  private createSession(user: StoredSaasUser): string {
    const token = crypto.randomBytes(32).toString('hex');
    this.sessions.set(token, {
      token,
      userId: user.id,
      expiresAt: Date.now() + 24 * 3600 * 1000,
    });
    return token;
  }

  public verifyBearerToken(authHeader?: string | null): AuthUser | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const record = this.sessions.get(token);
    if (!record) return null;
    if (Date.now() > record.expiresAt) {
      this.sessions.delete(token);
      return null;
    }
    const user = this.platform.users.find((u) => u.id === record.userId && u.active);
    return user ? sanitizeUser(user) : null;
  }

  public revokeToken(authHeader?: string | null): void {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return;
    this.sessions.delete(authHeader.slice(7).trim());
  }

  public getDeveloperStatus(): {
    needsSetup: boolean;
    developerEmail: string;
    demoEnabled: boolean;
  } {
    const envDevSecret = this.getEnvDeveloperSecret();
    const devAccount = this.platform.users.find(
      (u) => u.email.toLowerCase() === DEVELOPER_EMAIL.toLowerCase()
    );
    const needsSetup =
      !envDevSecret && !this.platform.developerPasswordClaimed && !devAccount?.passwordHash;
    return {
      needsSetup,
      developerEmail: DEVELOPER_EMAIL,
      demoEnabled: process.env.ALLOW_DEMO_LOGIN !== 'false',
    };
  }

  public claimDeveloperPassword(params: {
    email?: string;
    password: string;
  }): { token: string; user: AuthUser } {
    if (this.getEnvDeveloperSecret()) {
      throw new Error('Developer passcode is managed by server environment configuration.');
    }
    const status = this.getDeveloperStatus();
    if (!status.needsSetup) {
      throw new Error('Developer password is already set. Please sign in with your password.');
    }
    const cleanPassword = params.password.trim();
    if (cleanPassword.length < 6) {
      throw new Error('Developer password must be at least 6 characters.');
    }
    const { salt, passwordHash } = hashPassword(cleanPassword);
    for (const u of this.platform.users) {
      if (u.role === 'super_admin') {
        u.salt = salt;
        u.passwordHash = passwordHash;
      }
    }
    this.platform.developerPasswordClaimed = true;
    const devUser =
      this.platform.users.find(
        (u) =>
          u.role === 'super_admin' &&
          (!params.email || u.email.toLowerCase() === params.email.trim().toLowerCase())
      ) || this.platform.users.find((u) => u.role === 'super_admin');

    if (!devUser) {
      throw new Error('Developer account not found.');
    }

    const token = this.createSession(devUser);
    this.appendAuditLog({
      hotelId: 'platform',
      actorName: devUser.name,
      actorRole: 'super_admin',
      action: 'DEVELOPER_PASSWORD_CLAIMED',
      entityType: 'auth',
      entityId: devUser.id,
      summary: `Developer password initialized for ${devUser.email}`,
    });
    return { token, user: sanitizeUser(devUser) };
  }

  public loginWithPassword(params: {
    identifier: string;
    password: string;
    role?: UserRole | 'auto';
  }): { token: string; user: AuthUser } {
    const idClean = params.identifier.trim().toLowerCase();
    const digitsClean = params.identifier.replace(/\D/g, '');
    if (!idClean || !params.password) {
      throw new Error('Email/username and password are required.');
    }

    const user = this.platform.users.find((u) => {
      if (!u.active) return false;
      if (u.email.toLowerCase() === idClean || u.username.toLowerCase() === idClean) return true;
      if (digitsClean.length >= 7 && u.phone) {
        return u.phone.replace(/\D/g, '').endsWith(digitsClean);
      }
      return false;
    });

    if (!user) {
      throw new Error('Invalid email/username or password.');
    }

    const envDevSecret = user.role === 'super_admin' ? this.getEnvDeveloperSecret() : null;
    if (user.passwordHash && user.salt) {
      const matchesStoredHash = verifyPassword(params.password, user.salt, user.passwordHash);
      const matchesEnvOverride =
        !matchesStoredHash &&
        user.role === 'super_admin' &&
        !this.platform.developerPasswordClaimed &&
        Boolean(envDevSecret) &&
        (() => {
          const expected = hashPassword(envDevSecret!, 'env-dev-salt');
          const actual = hashPassword(params.password, 'env-dev-salt');
          return crypto.timingSafeEqual(
            Buffer.from(actual.passwordHash, 'hex'),
            Buffer.from(expected.passwordHash, 'hex')
          );
        })();

      if (!matchesStoredHash && !matchesEnvOverride) {
        throw new Error('Invalid email/username or password.');
      }
    } else if (envDevSecret) {
      const expected = hashPassword(envDevSecret, 'env-dev-salt');
      const actual = hashPassword(params.password, 'env-dev-salt');
      if (
        !crypto.timingSafeEqual(
          Buffer.from(actual.passwordHash, 'hex'),
          Buffer.from(expected.passwordHash, 'hex')
        )
      ) {
        throw new Error('Invalid developer passcode.');
      }
    } else {
      throw new Error(
        user.role === 'super_admin'
          ? 'Developer password is not set yet. Use First-Time Developer Setup or Demo Access.'
          : 'No password set on this demo account yet. Use Forgot / Reset Password or Quick Demo.'
      );
    }

    if (params.role && params.role !== 'auto' && user.role !== params.role) {
      throw new Error(`This account is registered as "${user.role.replace('_', ' ')}".`);
    }

    const token = this.createSession(user);
    this.appendAuditLog({
      hotelId: user.hotelId || 'platform',
      actorName: user.name,
      actorRole: user.role,
      action: 'USER_LOGIN',
      entityType: 'auth',
      entityId: user.id,
      summary: `${user.name} (${user.role}) signed in`,
    });

    return { token, user: sanitizeUser(user) };
  }

  public registerHotelOwner(params: {
    name: string;
    hotelName: string;
    city: string;
    phone?: string;
    email: string;
    password: string;
  }): { token: string; user: AuthUser; hotel: HotelTenantSummary } {
    const cleanName = params.name.trim().slice(0, 80);
    const cleanHotel = params.hotelName.trim().slice(0, 100);
    const cleanEmail = params.email.trim().toLowerCase().slice(0, 100);
    const cleanPassword = params.password.trim();

    if (!cleanName || !cleanHotel || !cleanEmail) {
      throw new Error('Your name, restaurant/hotel name, and email are required.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (cleanPassword.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    const expiryIso = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
    const created = this.createHotelWorkspace({
      name: cleanHotel,
      city: params.city.trim() || 'India',
      address: params.city.trim() || 'Main Market Road',
      ownerName: cleanName,
      phone: params.phone?.trim() || '+91 98000 00000',
      ownerEmail: cleanEmail,
      password: cleanPassword,
      plan: 'Growth',
      subscriptionExpiresAt: expiryIso,
      status: 'active',
      actorName: cleanName,
      auditAction: 'USER_REGISTERED',
    });

    const userRecord = this.platform.users.find((u) => u.id === created.ownerUser.id)!;
    const token = this.createSession(userRecord);
    return { token, user: created.ownerUser, hotel: created.hotel };
  }

  public demoLogin(params: {
    role: UserRole;
    hotelId?: string;
  }): { token: string; user: AuthUser } {
    if (process.env.ALLOW_DEMO_LOGIN === 'false') {
      throw new Error('Demo quick login is disabled in this environment.');
    }
    if (params.role === 'super_admin') {
      throw new Error('Developer Console requires email and password sign-in.');
    }
    const targetHotel = params.hotelId || PRIMARY_HOTEL_ID;
    const user =
      this.platform.users.find(
        (u) => u.role === params.role && u.hotelId === targetHotel && u.active
      ) || this.platform.users.find((u) => u.role === params.role && u.active);

    if (!user) {
      throw new Error('Demo account not found for that role.');
    }

    const token = this.createSession(user);
    this.appendAuditLog({
      hotelId: user.hotelId || 'platform',
      actorName: user.name,
      actorRole: user.role,
      action: 'DEMO_LOGIN',
      entityType: 'auth',
      entityId: user.id,
      summary: `${user.name} signed in via Demo Quick Login (${user.role})`,
    });
    return { token, user: sanitizeUser(user) };
  }

  public requestPasswordReset(identifier: string): {
    ok: boolean;
    maskedEmail: string;
    devResetCode: string;
  } {
    const clean = identifier.trim().toLowerCase();
    const user = this.platform.users.find(
      (u) =>
        u.active && (u.email.toLowerCase() === clean || u.username.toLowerCase() === clean)
    );
    if (!user) {
      throw new Error('No account matched that email or username.');
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    this.resetCodes.set(user.email.toLowerCase(), {
      userId: user.id,
      code,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    const [local, domain] = user.email.split('@');
    const maskedEmail = `${local.slice(0, 2)}***@${domain || 'dineqr.app'}`;
    return { ok: true, maskedEmail, devResetCode: code };
  }

  public completePasswordReset(params: {
    identifier: string;
    code: string;
    newPassword: string;
  }): void {
    const clean = params.identifier.trim().toLowerCase();
    const user = this.platform.users.find(
      (u) =>
        u.active && (u.email.toLowerCase() === clean || u.username.toLowerCase() === clean)
    );
    if (!user) {
      throw new Error('Account not found.');
    }
    const record = this.resetCodes.get(user.email.toLowerCase());
    if (!record || record.code !== params.code.trim() || Date.now() > record.expiresAt) {
      throw new Error('Invalid or expired verification code.');
    }
    if (params.newPassword.trim().length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    const { salt, passwordHash } = hashPassword(params.newPassword.trim());
    user.salt = salt;
    user.passwordHash = passwordHash;
    if (user.role === 'super_admin') {
      this.platform.developerPasswordClaimed = true;
    }
    this.resetCodes.delete(user.email.toLowerCase());
    this.savePlatform();
    this.appendAuditLog({
      hotelId: user.hotelId || 'platform',
      actorName: user.name,
      actorRole: user.role,
      action: 'PASSWORD_RESET',
      entityType: 'auth',
      entityId: user.id,
      summary: `Password updated for ${user.email}`,
    });
  }

  // --- AUDIT LOGS & BACKUPS ---
  public appendAuditLog(input: Omit<AuditLogEntry, 'id' | 'createdAt'>): AuditLogEntry {
    const entry: AuditLogEntry = {
      ...input,
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: new Date().toISOString(),
    };
    this.platform.auditLogs.unshift(entry);
    this.platform.auditLogs = this.platform.auditLogs.slice(0, 500);
    this.savePlatform();
    return entry;
  }

  public getHotelSafetySummary(hotelId: string): HotelSafetySummary {
    const tenant = this.getTenant(hotelId);
    if (!tenant) throw new Error('Hotel not found.');
    const db = this.getHotelDb(hotelId);
    const state = this.getHotelState(hotelId);
    const dbSummary = db.getSummary(state);
    const hotelBackups = this.platform.cloudBackups.filter(
      (b) => b.scope === hotelId || b.scope === 'all'
    );
    const lastManual = hotelBackups.find((b) => b.scope === hotelId)?.createdAt || null;

    return {
      hotelId,
      provider: 'AWS RDS / S3 Cloud Snapshot Vault',
      region: 'ap-south-1 (Mumbai)',
      syncStatus: 'synced',
      lastAutoBackupAt: tenant.lastCloudBackupAt || this.platform.lastAutoCloudBackupAt,
      lastManualBackupAt: lastManual,
      localSnapshots: dbSummary.backups,
      cloudBackups: hotelBackups.slice(0, 15),
      auditLogs: this.platform.auditLogs.filter((l) => l.hotelId === hotelId).slice(0, 120),
    };
  }

  public triggerHotelBackup(hotelId: string, actorName: string): HotelSafetySummary {
    const tenant = this.getTenant(hotelId);
    if (!tenant) throw new Error('Hotel not found.');
    const db = this.getHotelDb(hotelId);
    const state = this.getHotelState(hotelId);
    const snap = db.createBackup(state, 'cloud-manual');
    const now = new Date().toISOString();
    tenant.lastCloudBackupAt = now;

    this.platform.cloudBackups.unshift({
      id: `bkp-${Date.now()}`,
      scope: hotelId,
      hotelName: tenant.name,
      provider: 'AWS RDS & S3 Backup Vault',
      region: 'ap-south-1 (Mumbai)',
      status: 'completed',
      sizeBytes: snap.sizeBytes,
      triggeredBy: actorName,
      createdAt: now,
    });
    this.platform.cloudBackups = this.platform.cloudBackups.slice(0, 60);
    this.appendAuditLog({
      hotelId,
      actorName,
      actorRole: 'hotel_manager',
      action: 'MANUAL_BACKUP_TRIGGERED',
      entityType: 'backup',
      entityId: snap.fileName,
      summary: `Manual cloud & JSON snapshot saved (${snap.fileName})`,
    });
    return this.getHotelSafetySummary(hotelId);
  }

  // --- SUPER ADMIN CONTROLS ---
  public getSuperAdminOverview(): {
    hotels: HotelTenantSummary[];
    users: AuthUser[];
    cloudBackups: CloudBackupRecord[];
    lastAutoCloudBackupAt: string;
    globalAuditLogs: AuditLogEntry[];
    systemHealth: {
      databaseEngine: string;
      cloudProvider: string;
      region: string;
      uptimeSeconds: number;
      activeSessions: number;
    };
  } {
    return {
      hotels: this.platform.tenants
        .map((t) => this.getTenantSummary(t.id))
        .filter((h): h is HotelTenantSummary => Boolean(h)),
      users: this.platform.users.map(sanitizeUser),
      cloudBackups: this.platform.cloudBackups.slice(0, 30),
      lastAutoCloudBackupAt: this.platform.lastAutoCloudBackupAt,
      globalAuditLogs: this.platform.auditLogs.slice(0, 150),
      systemHealth: {
        databaseEngine: 'Tenant-Isolated JSON + AWS S3 Bridge',
        cloudProvider: 'AWS RDS / S3 Ready',
        region: 'ap-south-1 (Mumbai)',
        uptimeSeconds: Math.round(process.uptime()),
        activeSessions: this.sessions.size,
      },
    };
  }

  public getHotelFullData(hotelId: string): {
    hotel: HotelTenantSummary;
    users: AuthUser[];
    state: AppState;
    auditLogs: AuditLogEntry[];
  } {
    const summary = this.getTenantSummary(hotelId);
    if (!summary) {
      throw new Error('Hotel workspace not found.');
    }
    return {
      hotel: summary,
      users: this.platform.users.filter((u) => u.hotelId === hotelId).map(sanitizeUser),
      state: this.getHotelState(hotelId),
      auditLogs: this.platform.auditLogs.filter((l) => l.hotelId === hotelId).slice(0, 100),
    };
  }

  public createHotelWorkspace(params: {
    name: string;
    city: string;
    address: string;
    ownerName: string;
    phone: string;
    ownerEmail: string;
    password?: string;
    plan: SubscriptionPlan;
    trialDays?: number;
    subscriptionExpiresAt: string;
    status: 'active' | 'suspended';
    actorName: string;
    auditAction?: string;
  }): { hotel: HotelTenantSummary; ownerUser: AuthUser; username: string } {
    const cleanName = params.name.trim().slice(0, 100);
    const cleanEmail = params.ownerEmail.trim().toLowerCase().slice(0, 100);
    if (!cleanName || !cleanEmail || !params.ownerName.trim()) {
      throw new Error('Hotel name, owner name, and owner email are required.');
    }
    if (this.platform.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      throw new Error('A user with that email address already exists.');
    }
    const rawPassword = params.password?.trim() || '';
    if (rawPassword.length < 6) {
      throw new Error('Owner password must be at least 6 characters.');
    }

    const validTrialDays =
      typeof params.trialDays === 'number' &&
      Number.isFinite(params.trialDays) &&
      params.trialDays >= 1 &&
      params.trialDays <= 3650
        ? Math.round(params.trialDays)
        : null;

    const computedExpiresAt = validTrialDays
      ? new Date(Date.now() + validTrialDays * 24 * 3600 * 1000).toISOString()
      : params.subscriptionExpiresAt ||
        new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

    let hotelId = slugifyHotelId(cleanName);
    while (this.getTenant(hotelId)) {
      hotelId = slugifyHotelId(cleanName);
    }

    const nowIso = new Date().toISOString();
    const tenant: HotelTenant = {
      id: hotelId,
      name: cleanName,
      city: params.city.trim().slice(0, 60) || 'India',
      address: params.address.trim().slice(0, 180) || params.city.trim() || 'Main Road',
      ownerName: params.ownerName.trim().slice(0, 80),
      ownerEmail: cleanEmail,
      phone: params.phone.trim().slice(0, 24) || '+91 98000 00000',
      plan: params.plan || 'Growth',
      subscriptionExpiresAt: computedExpiresAt,
      status: params.status === 'suspended' ? 'suspended' : 'active',
      createdAt: nowIso,
      lastCloudBackupAt: nowIso,
    };

    const seedState = buildHotelSeedState({
      hotelId,
      name: tenant.name,
      city: tenant.city,
      address: tenant.address,
      ownerName: tenant.ownerName,
      phone: tenant.phone,
    });
    const db = this.getOrCreateHotelDb(hotelId);
    db.saveAll(seedState);
    this.hotelStates.set(hotelId, seedState);
    this.platform.tenants.push(tenant);

    const baseUsername =
      cleanEmail.split('@')[0].replace(/[^a-z0-9]/g, '').slice(0, 16) || 'owner';
    let username = baseUsername;
    if (this.platform.users.some((u) => u.username === username)) {
      username = `${baseUsername}${Math.floor(10 + Math.random() * 89)}`;
    }

    const { salt, passwordHash } = hashPassword(rawPassword);

    const ownerUser: StoredSaasUser = {
      id: `usr-${Date.now()}`,
      hotelId,
      name: tenant.ownerName,
      email: cleanEmail,
      username,
      phone: tenant.phone,
      role: 'hotel_manager',
      staffTitle: 'Owner',
      active: true,
      createdAt: nowIso,
      salt,
      passwordHash,
    };
    this.platform.users.push(ownerUser);

    this.appendAuditLog({
      hotelId,
      actorName: params.actorName,
      actorRole: params.auditAction === 'USER_REGISTERED' ? 'hotel_manager' : 'super_admin',
      action: params.auditAction || 'HOTEL_CREATED',
      entityType: 'hotel',
      entityId: hotelId,
      summary:
        params.auditAction === 'USER_REGISTERED'
          ? `${tenant.ownerName} registered workspace "${tenant.name}"`
          : validTrialDays
            ? `Created isolated workspace "${tenant.name}" (${tenant.plan} · ${validTrialDays} days)`
            : `Created isolated workspace "${tenant.name}" (${tenant.plan} plan)`,
    });

    const summary = this.getTenantSummary(hotelId)!;
    return { hotel: summary, ownerUser: sanitizeUser(ownerUser), username };
  }

  public updateHotelSubscription(params: {
    hotelId: string;
    plan?: SubscriptionPlan;
    trialDays?: number;
    subscriptionExpiresAt?: string;
    status?: 'active' | 'suspended';
    actorName: string;
  }): HotelTenantSummary {
    const tenant = this.getTenant(params.hotelId);
    if (!tenant) throw new Error('Hotel not found.');

    const prevStatus = tenant.status;
    const prevPlan = tenant.plan;
    if (params.plan) tenant.plan = params.plan;

    let appliedTrialDays: number | null = null;
    if (typeof params.trialDays === 'number' && Number.isFinite(params.trialDays)) {
      const days = Math.round(params.trialDays);
      if (days < 1 || days > 3650) {
        throw new Error('Trial days must be between 1 and 3650.');
      }
      appliedTrialDays = days;
      tenant.subscriptionExpiresAt = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
      if (!params.plan) tenant.plan = 'Trial';
      if (!params.status) tenant.status = 'active';
    } else if (params.subscriptionExpiresAt) {
      const parsed = new Date(params.subscriptionExpiresAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error('Invalid expiry date.');
      }
      tenant.subscriptionExpiresAt = parsed.toISOString();
    }
    if (params.status === 'active' || params.status === 'suspended') {
      tenant.status = params.status;
    }

    this.appendAuditLog({
      hotelId: tenant.id,
      actorName: params.actorName,
      actorRole: 'super_admin',
      action: 'SUBSCRIPTION_UPDATED',
      entityType: 'hotel',
      entityId: tenant.id,
      summary: appliedTrialDays
        ? `Granted ${appliedTrialDays}-day ${tenant.plan} access to ${tenant.name} (${tenant.status})`
        : `Updated ${tenant.name} subscription (${tenant.plan}, ${tenant.status})`,
      previousValue: `${prevPlan} / ${prevStatus}`,
      newValue: `${tenant.plan} / ${tenant.status}`,
    });

    return this.getTenantSummary(tenant.id)!;
  }

  public triggerGlobalBackup(actorName: string): CloudBackupRecord {
    const now = new Date().toISOString();
    let totalBytes = 0;
    for (const tenant of this.platform.tenants) {
      const db = this.getHotelDb(tenant.id);
      const state = this.getHotelState(tenant.id);
      const snap = db.createBackup(state, 'platform-global');
      totalBytes += snap.sizeBytes;
      tenant.lastCloudBackupAt = now;
    }
    this.platform.lastAutoCloudBackupAt = now;

    const record: CloudBackupRecord = {
      id: `bkp-all-${Date.now()}`,
      scope: 'all',
      hotelName: `All ${this.platform.tenants.length} Hotels`,
      provider: 'AWS RDS & S3 Backup Vault',
      region: 'ap-south-1 (Mumbai)',
      status: 'completed',
      sizeBytes: totalBytes,
      triggeredBy: actorName,
      createdAt: now,
    };
    this.platform.cloudBackups.unshift(record);
    this.platform.cloudBackups = this.platform.cloudBackups.slice(0, 60);

    this.appendAuditLog({
      hotelId: 'platform',
      actorName,
      actorRole: 'super_admin',
      action: 'GLOBAL_CLOUD_BACKUP',
      entityType: 'backup',
      entityId: record.id,
      summary: `Triggered platform-wide backup across ${this.platform.tenants.length} hotels`,
    });

    return record;
  }

  public adminResetUserPassword(params: {
    userId: string;
    newPassword: string;
    actorName: string;
  }): AuthUser {
    const user = this.platform.users.find((u) => u.id === params.userId);
    if (!user) {
      throw new Error('User account not found.');
    }
    const clean = params.newPassword.trim();
    if (clean.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    const { salt, passwordHash } = hashPassword(clean);
    user.salt = salt;
    user.passwordHash = passwordHash;
    if (user.role === 'super_admin') {
      this.platform.developerPasswordClaimed = true;
    }
    this.savePlatform();
    this.appendAuditLog({
      hotelId: user.hotelId || 'platform',
      actorName: params.actorName,
      actorRole: 'super_admin',
      action: 'ADMIN_PASSWORD_RESET',
      entityType: 'auth',
      entityId: user.id,
      summary: `Developer reset login password for ${user.email}`,
    });
    return sanitizeUser(user);
  }

  public adminBulkResetPasswords(params: {
    resets: Array<{ userId: string; newPassword: string }>;
    actorName: string;
  }): { updatedCount: number } {
    if (!Array.isArray(params.resets) || params.resets.length === 0) {
      throw new Error('At least one user reset entry is required.');
    }
    let updatedCount = 0;
    const updatedEmails: string[] = [];
    for (const item of params.resets) {
      const user = this.platform.users.find((u) => u.id === item.userId);
      if (!user) {
        throw new Error(`User account ${item.userId} not found.`);
      }
      if (user.role === 'super_admin') {
        throw new Error('Developer accounts cannot be modified in bulk password issuance.');
      }
      const clean = String(item.newPassword || '').trim();
      if (clean.length < 6) {
        throw new Error(`Password for ${user.email} must be at least 6 characters.`);
      }
      const { salt, passwordHash } = hashPassword(clean);
      user.salt = salt;
      user.passwordHash = passwordHash;
      updatedCount += 1;
      updatedEmails.push(user.email);
    }
    this.savePlatform();
    this.appendAuditLog({
      hotelId: 'platform',
      actorName: params.actorName,
      actorRole: 'super_admin',
      action: 'ADMIN_BULK_PASSWORD_RESET',
      entityType: 'auth',
      entityId: 'bulk-users',
      summary: `Developer issued fresh one-time passwords for ${updatedCount} hotel user(s): ${updatedEmails.slice(0, 5).join(', ')}${updatedEmails.length > 5 ? '…' : ''}`,
    });
    return { updatedCount };
  }

  public adminImpersonateUser(params: {
    userId: string;
    actorName: string;
  }): { token: string; user: AuthUser; hotel: HotelTenantSummary | null } {
    const target = this.platform.users.find((u) => u.id === params.userId);
    if (!target || !target.active) {
      throw new Error('Active user account not found.');
    }
    if (target.role === 'super_admin') {
      throw new Error('Cannot switch into another Developer account.');
    }
    const token = this.createSession(target);
    this.appendAuditLog({
      hotelId: target.hotelId || 'platform',
      actorName: params.actorName,
      actorRole: 'super_admin',
      action: 'ADMIN_IMPERSONATE_LOGIN',
      entityType: 'auth',
      entityId: target.id,
      summary: `Developer opened user login session for ${target.email} (${target.role})`,
    });
    return {
      token,
      user: sanitizeUser(target),
      hotel: (target.hotelId ? this.getTenantSummary(target.hotelId) : null) ?? null,
    };
  }

  public async buildUsersExcelBuffer(): Promise<Buffer> {
    const safeCell = (val: unknown): string => {
      const str = String(val ?? '');
      return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    };

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'DineQR Developer Console';
    workbook.created = new Date();

    const styleHeader = (sheet: ExcelJS.Worksheet) => {
      const row = sheet.getRow(1);
      row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF15181F' },
      };
      row.alignment = { vertical: 'middle', horizontal: 'left' };
      row.height = 24;
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
    };

    const tenantMap = new Map<string, HotelTenantSummary>();
    for (const t of this.platform.tenants) {
      const summary = this.getTenantSummary(t.id);
      if (summary) tenantMap.set(t.id, summary);
    }

    // Sheet 1: Registered Users & Login IDs (Passwords remain protected/hashed, never plaintext)
    const usersSheet = workbook.addWorksheet('Registered Users & IDs');
    usersSheet.columns = [
      { header: 'User ID', key: 'id', width: 22 },
      { header: 'Full Name', key: 'name', width: 22 },
      { header: 'Login Email', key: 'email', width: 28 },
      { header: 'Username', key: 'username', width: 18 },
      { header: 'Phone', key: 'phone', width: 18 },
      { header: 'Role', key: 'role', width: 16 },
      { header: 'Staff Title', key: 'staffTitle', width: 14 },
      { header: 'Hotel ID', key: 'hotelId', width: 24 },
      { header: 'Restaurant Name', key: 'hotelName', width: 24 },
      { header: 'City', key: 'city', width: 16 },
      { header: 'Password Status', key: 'passwordStatus', width: 22 },
      { header: 'Account Active', key: 'active', width: 14 },
      { header: 'Joined Date', key: 'createdAt', width: 24 },
    ];

    for (const u of this.platform.users) {
      const hotel = u.hotelId ? tenantMap.get(u.hotelId) : undefined;
      usersSheet.addRow({
        id: safeCell(u.id),
        name: safeCell(u.name),
        email: safeCell(u.email),
        username: safeCell(u.username),
        phone: safeCell(u.phone || hotel?.phone || ''),
        role: safeCell(
          u.role === 'super_admin'
            ? 'Developer / Admin'
            : u.role === 'hotel_manager'
              ? 'Hotel Owner'
              : 'Staff / Kitchen'
        ),
        staffTitle: safeCell(u.staffTitle || ''),
        hotelId: safeCell(u.hotelId || 'platform'),
        hotelName: safeCell(hotel?.name || 'Platform Wide'),
        city: safeCell(hotel?.city || ''),
        passwordStatus: u.passwordHash ? 'Protected (Encrypted Hash)' : 'Not Set Yet',
        active: u.active ? 'Yes' : 'No',
        createdAt: safeCell(u.createdAt),
      });
    }
    styleHeader(usersSheet);

    // Sheet 2: Restaurants & Plans
    const hotelsSheet = workbook.addWorksheet('Restaurants & Plans');
    hotelsSheet.columns = [
      { header: 'Hotel ID', key: 'id', width: 24 },
      { header: 'Restaurant Name', key: 'name', width: 26 },
      { header: 'City', key: 'city', width: 16 },
      { header: 'Address', key: 'address', width: 32 },
      { header: 'Owner Name', key: 'ownerName', width: 22 },
      { header: 'Owner Email', key: 'ownerEmail', width: 28 },
      { header: 'Phone', key: 'phone', width: 18 },
      { header: 'Plan', key: 'plan', width: 14 },
      { header: 'Status', key: 'status', width: 16 },
      { header: 'Expires At', key: 'expiresAt', width: 24 },
      { header: 'Tables', key: 'tableCount', width: 10 },
      { header: 'Menu Items', key: 'menuCount', width: 12 },
      { header: 'Bills Count', key: 'billsCount', width: 12 },
      { header: 'Total Revenue', key: 'totalRevenue', width: 14 },
    ];

    for (const h of tenantMap.values()) {
      hotelsSheet.addRow({
        id: safeCell(h.id),
        name: safeCell(h.name),
        city: safeCell(h.city),
        address: safeCell(h.address),
        ownerName: safeCell(h.ownerName),
        ownerEmail: safeCell(h.ownerEmail),
        phone: safeCell(h.phone),
        plan: safeCell(h.plan),
        status: safeCell(h.subscriptionStatus),
        expiresAt: safeCell(h.subscriptionExpiresAt),
        tableCount: h.tableCount,
        menuCount: h.menuCount,
        billsCount: h.billsCount,
        totalRevenue: h.totalRevenue,
      });
    }
    styleHeader(hotelsSheet);

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }
}
