import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AppState } from '../types';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogle(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Sheets access token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogle(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

/**
 * Extracts a Google Spreadsheet ID from any Google Sheets URL or a direct Spreadsheet ID.
 */
export function extractSpreadsheetId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Direct match for /spreadsheets/d/<ID>
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{15,})/);
  if (urlMatch?.[1]) return urlMatch[1];

  // Query param fallback (?id=<ID>)
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9-_]{15,})/);
  if (queryMatch?.[1]) return queryMatch[1];

  // Raw spreadsheet ID pasted directly
  if (/^[a-zA-Z0-9-_]{20,80}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

export const DATABASE_SHEET_TABS = [
  'Settings',
  'Tables',
  'Menu',
  'Orders',
  'Bills',
  'Customers',
  'Staff',
  'Offers',
  'Messages',
] as const;

type SheetTabName = (typeof DATABASE_SHEET_TABS)[number];

function buildOverviewRows(state: AppState): (string | number | boolean)[][] {
  const totalRevenue = state.bills.reduce((sum, b) => sum + b.grandTotal, 0);
  const activeTables = state.tables.filter((t) => t.status !== 'available').length;
  const rows: (string | number | boolean)[][] = [
    ['DineQR Live Database Overview', state.settings.name, '', '', '', ''],
    ['Last Synced', new Date().toLocaleString('en-IN'), 'Total Revenue', totalRevenue, 'Active Tables', activeTables],
    ['Tables', state.tables.length, 'Menu Items', state.menu.length, 'Orders', state.orders.length],
    ['Bills Settled', state.bills.length, 'Customers', state.customers.length, 'Staff', state.staff.length],
    ['', '', '', '', '', ''],
    ['Recent Orders (Live)', 'Table', 'Customer', 'Items', 'Subtotal', 'Status'],
    ...state.orders.slice(0, 30).map((o) => [
      o.orderNumber,
      o.tableName,
      o.customerName,
      o.items.map((i) => `${i.name} x${i.qty}`).join(', '),
      o.subtotal,
      o.status,
    ]),
    ['', '', '', '', '', ''],
    ['Recent Bills (Settled)', 'Table', 'Customer', 'Payment', 'Grand Total', 'Settled At'],
    ...state.bills.slice(0, 30).map((b) => [
      b.billNumber,
      b.tableName,
      b.customerName,
      b.paymentMethod,
      b.grandTotal,
      b.settledAt,
    ]),
  ];
  return rows;
}

function stateToSheetValues(state: AppState): Record<SheetTabName, (string | number | boolean)[][]> {
  return {
    Settings: [
      ['field', 'value'],
      ...Object.entries(state.settings).map(([k, v]) => [k, v ?? '']),
    ],
    Tables: [
      [
        'id',
        'number',
        'name',
        'zone',
        'capacity',
        'baseCharge',
        'status',
        'pin',
        'sessionStartedAt',
        'customerName',
        'customerPhone',
      ],
      ...state.tables.map((t) => [
        t.id,
        t.number,
        t.name,
        t.zone,
        t.capacity,
        t.baseCharge,
        t.status,
        t.pin ?? '',
        t.sessionStartedAt ?? '',
        t.customerName ?? '',
        t.customerPhone ?? '',
      ]),
    ],
    Menu: [
      ['id', 'name', 'category', 'price', 'isVeg', 'isChefSpecial', 'inStock', 'description', 'image'],
      ...state.menu.map((m) => [
        m.id,
        m.name,
        m.category,
        m.price,
        m.isVeg,
        m.isChefSpecial,
        m.inStock,
        m.description,
        m.image ?? '',
      ]),
    ],
    Orders: [
      [
        'id',
        'orderNumber',
        'tableId',
        'tableName',
        'orderType',
        'customerName',
        'customerPhone',
        'cookingInstructions',
        'itemsJson',
        'subtotal',
        'status',
        'createdAt',
        'billed',
      ],
      ...state.orders.map((o) => [
        o.id,
        o.orderNumber,
        o.tableId ?? '',
        o.tableName,
        o.orderType,
        o.customerName,
        o.customerPhone,
        o.cookingInstructions,
        JSON.stringify(o.items),
        o.subtotal,
        o.status,
        o.createdAt,
        o.billed,
      ]),
    ],
    Bills: [
      [
        'id',
        'billNumber',
        'tableId',
        'tableName',
        'orderType',
        'customerName',
        'customerPhone',
        'itemsJson',
        'subtotal',
        'discountType',
        'discountValue',
        'discountAmount',
        'extraChargeLabel',
        'extraChargeAmount',
        'taxAmount',
        'grandTotal',
        'paymentMethod',
        'includeUpiQr',
        'settledAt',
      ],
      ...state.bills.map((b) => [
        b.id,
        b.billNumber,
        b.tableId ?? '',
        b.tableName,
        b.orderType,
        b.customerName,
        b.customerPhone,
        JSON.stringify(b.items),
        b.subtotal,
        b.discountType,
        b.discountValue,
        b.discountAmount,
        b.extraChargeLabel,
        b.extraChargeAmount,
        b.taxAmount,
        b.grandTotal,
        b.paymentMethod,
        b.includeUpiQr,
        b.settledAt,
      ]),
    ],
    Customers: [
      ['id', 'name', 'phone', 'visits', 'totalSpent', 'lastVisit'],
      ...state.customers.map((c) => [c.id, c.name, c.phone, c.visits, c.totalSpent, c.lastVisit]),
    ],
    Staff: [
      ['id', 'name', 'role', 'phone', 'shift', 'checkedIn', 'lastCheckIn', 'salary'],
      ...state.staff.map((s) => [
        s.id,
        s.name,
        s.role,
        s.phone,
        s.shift,
        s.checkedIn,
        s.lastCheckIn ?? '',
        s.salary,
      ]),
    ],
    Offers: [
      ['id', 'code', 'title', 'description', 'discountType', 'value', 'minOrder', 'active'],
      ...state.offers.map((o) => [
        o.id,
        o.code,
        o.title,
        o.description,
        o.discountType,
        o.value,
        o.minOrder,
        o.active,
      ]),
    ],
    Messages: [
      ['id', 'tableId', 'tableName', 'type', 'senderName', 'text', 'createdAt', 'read'],
      ...state.messages.map((m) => [
        m.id,
        m.tableId ?? '',
        m.tableName,
        m.type,
        m.senderName,
        m.text,
        m.createdAt,
        m.read,
      ]),
    ],
  };
}

async function sheetsFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMsg = body?.error?.message || `Google Sheets API error (${res.status})`;
    if (res.status === 401) {
      cachedAccessToken = null;
      throw new Error('Google session expired. Please click Sign in with Google again.');
    }
    if (res.status === 403) {
      throw new Error(
        `Permission denied on this Google Sheet (${apiMsg}). Sign in with the Google account that owns this sheet or give it Editor access.`
      );
    }
    throw new Error(apiMsg);
  }
  return body as T;
}

export async function createNewGoogleSheet(
  accessToken: string,
  restaurantName: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const title = `${restaurantName || 'DineQR'} - Restaurant Database`;
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        { properties: { title: 'Overview' } },
        ...DATABASE_SHEET_TABS.map((tabName) => ({
          properties: { title: tabName },
        })),
      ],
    }),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl || buildSpreadsheetUrl(created.spreadsheetId),
    title: created.properties?.title || title,
  };
}

export async function syncDatabaseToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  state: AppState
): Promise<{ title: string; spreadsheetUrl: string; totalRows: number; syncedAt: string }> {
  // 1. Fetch spreadsheet metadata to discover actual tab names (never assume Sheet1 exists)
  const meta = await sheetsFetch<{
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,sheets.properties.title`,
    accessToken
  );

  const existingTabsList = (meta.sheets || [])
    .map((s) => s.properties?.title)
    .filter(Boolean) as string[];
  const existingTabs = new Set(existingTabsList);

  // If the first sheet is not one of the 9 collection tabs (e.g., default "Sheet1" or "Overview"),
  // also populate it with a live restaurant overview so the spreadsheet is immediately readable on open!
  const firstSheetTitle = existingTabsList[0];
  const overviewTabTitle =
    firstSheetTitle &&
    !(DATABASE_SHEET_TABS as readonly string[]).includes(firstSheetTitle)
      ? firstSheetTitle
      : null;

  // 2. Add any missing collection tabs
  const missingTabs = DATABASE_SHEET_TABS.filter((tab) => !existingTabs.has(tab));
  if (missingTabs.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((tabName) => ({
            addSheet: { properties: { title: tabName } },
          })),
        }),
      }
    );
  }

  // 3. Clear existing content in our tabs so deleted rows do not remain stale
  const tabsToClear: string[] = [...DATABASE_SHEET_TABS];
  if (overviewTabTitle) tabsToClear.unshift(overviewTabTitle);

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: tabsToClear.map((tab) => `'${tab.replace(/'/g, "''")}'!A:Z`),
      }),
    }
  );

  // 4. Write overview tab (if present) + all 9 collection tabs cleanly in one batchUpdate
  const sheetData = stateToSheetValues(state);
  let totalRows = 0;
  const dataPayload: {
    range: string;
    majorDimension: 'ROWS';
    values: (string | number | boolean)[][];
  }[] = [];

  if (overviewTabTitle) {
    dataPayload.push({
      range: `'${overviewTabTitle.replace(/'/g, "''")}'!A1`,
      majorDimension: 'ROWS',
      values: buildOverviewRows(state),
    });
  }

  for (const tab of DATABASE_SHEET_TABS) {
    const values = sheetData[tab];
    totalRows += Math.max(0, values.length - 1);
    dataPayload.push({
      range: `'${tab}'!A1`,
      majorDimension: 'ROWS',
      values,
    });
  }

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: dataPayload,
      }),
    }
  );

  return {
    title: meta.properties?.title || 'Google Sheet',
    spreadsheetUrl: buildSpreadsheetUrl(spreadsheetId),
    totalRows,
    syncedAt: new Date().toISOString(),
  };
}

function rowsToObjects(values?: string[][]): Record<string, string>[] {
  if (!Array.isArray(values) || values.length < 2) return [];
  const headers = values[0].map((h) => String(h ?? '').trim());
  return values
    .slice(1)
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row) => {
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        if (h && h !== '__proto__' && h !== 'constructor' && h !== 'prototype') {
          obj[h] = row[idx] !== undefined ? String(row[idx]) : '';
        }
      });
      return obj;
    });
}

function toBool(v: string | undefined, def = false): boolean {
  const s = String(v ?? '').trim().toLowerCase();
  if (s === 'true' || s === 'yes' || s === '1') return true;
  if (s === 'false' || s === 'no' || s === '0') return false;
  return def;
}

function parseItemsJson(raw: string | undefined) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function restoreDatabaseFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string
): Promise<{ title: string; payload: Record<string, unknown>; sheetsRead: number }> {
  // 1. Inspect existing tabs first
  const meta = await sheetsFetch<{
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,sheets.properties.title`,
    accessToken
  );

  const actualTabMap = new Map<string, string>();
  for (const s of meta.sheets || []) {
    const t = s.properties?.title;
    if (t) actualTabMap.set(t.toLowerCase(), t);
  }

  const matchedTabs = DATABASE_SHEET_TABS.filter((tab) =>
    actualTabMap.has(tab.toLowerCase())
  ).map((tab) => ({
    canonical: tab,
    actual: actualTabMap.get(tab.toLowerCase())!,
  }));

  if (matchedTabs.length === 0) {
    throw new Error(
      'No DineQR tabs found in this Google Sheet. First save data to this sheet or check the link.'
    );
  }

  const query = matchedTabs
    .map((t) => `ranges=${encodeURIComponent(`'${t.actual}'!A1:Z2001`)}`)
    .join('&');

  const batch = await sheetsFetch<{
    valueRanges?: { range?: string; values?: string[][] }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${query}`,
    accessToken
  );

  const payload: Record<string, unknown> = {};

  matchedTabs.forEach((tab, idx) => {
    const values = batch.valueRanges?.[idx]?.values;
    const rows = rowsToObjects(values);

    if (tab.canonical === 'Settings' && rows.length > 0) {
      const settingsObj: Record<string, unknown> = {};
      for (const r of rows) {
        if (r.field) settingsObj[r.field] = r.value ?? '';
      }
      payload.settings = settingsObj;
    } else if (tab.canonical === 'Tables') {
      payload.tables = rows.map((r) => ({
        id: r.id,
        number: Number(r.number) || 1,
        name: r.name,
        zone: r.zone === 'lounge' ? 'lounge' : 'dining',
        capacity: Number(r.capacity) || 4,
        baseCharge: Number(r.baseCharge) || 0,
        status: r.status || 'available',
        pin: r.pin?.trim() || null,
        sessionStartedAt: r.sessionStartedAt?.trim() || null,
        customerName: r.customerName?.trim() || undefined,
        customerPhone: r.customerPhone?.trim() || undefined,
      }));
    } else if (tab.canonical === 'Menu') {
      payload.menu = rows.map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category || 'Main Course',
        price: Number(r.price) || 100,
        isVeg: toBool(r.isVeg, true),
        isChefSpecial: toBool(r.isChefSpecial, false),
        inStock: toBool(r.inStock, true),
        description: r.description || '',
        image: r.image?.trim() || undefined,
      }));
    } else if (tab.canonical === 'Orders') {
      payload.orders = rows.map((r) => ({
        id: r.id || `ord-${Date.now()}`,
        orderNumber: r.orderNumber || 'KOT-1000',
        tableId: r.tableId?.trim() || null,
        tableName: r.tableName || 'Table',
        orderType: r.orderType === 'takeaway' ? 'takeaway' : 'dine_in',
        customerName: r.customerName || 'Guest',
        customerPhone: r.customerPhone || '',
        cookingInstructions: r.cookingInstructions || '',
        items: parseItemsJson(r.itemsJson),
        subtotal: Number(r.subtotal) || 0,
        status: r.status || 'new',
        createdAt: r.createdAt || new Date().toISOString(),
        billed: toBool(r.billed, false),
      }));
    } else if (tab.canonical === 'Bills') {
      payload.bills = rows.map((r) => ({
        id: r.id || `bill-${Date.now()}`,
        billNumber: r.billNumber || 'INV-2600',
        tableId: r.tableId?.trim() || null,
        tableName: r.tableName || 'Table',
        orderType: r.orderType === 'takeaway' ? 'takeaway' : 'dine_in',
        customerName: r.customerName || 'Walk-in Guest',
        customerPhone: r.customerPhone || '',
        items: parseItemsJson(r.itemsJson),
        subtotal: Number(r.subtotal) || 0,
        discountType: r.discountType === 'percent' ? 'percent' : 'amount',
        discountValue: Number(r.discountValue) || 0,
        discountAmount: Number(r.discountAmount) || 0,
        extraChargeLabel: r.extraChargeLabel || '',
        extraChargeAmount: Number(r.extraChargeAmount) || 0,
        taxAmount: Number(r.taxAmount) || 0,
        grandTotal: Number(r.grandTotal) || 0,
        paymentMethod: r.paymentMethod || 'UPI',
        includeUpiQr: toBool(r.includeUpiQr, true),
        settledAt: r.settledAt || new Date().toISOString(),
      }));
    } else if (tab.canonical === 'Customers') {
      payload.customers = rows.map((r) => ({
        id: r.id || `cust-${Date.now()}`,
        name: r.name || 'Guest',
        phone: r.phone || '',
        visits: Number(r.visits) || 1,
        totalSpent: Number(r.totalSpent) || 0,
        lastVisit: r.lastVisit || new Date().toISOString(),
      }));
    } else if (tab.canonical === 'Staff') {
      payload.staff = rows.map((r) => ({
        id: r.id || `st-${Date.now()}`,
        name: r.name || 'Staff',
        role: r.role || 'Waiter',
        phone: r.phone || '',
        shift: r.shift || 'Full Day',
        checkedIn: toBool(r.checkedIn, false),
        lastCheckIn: r.lastCheckIn?.trim() || null,
        salary: Number(r.salary) || 0,
      }));
    } else if (tab.canonical === 'Offers') {
      payload.offers = rows.map((r) => ({
        id: r.id || `off-${Date.now()}`,
        code: (r.code || 'OFFER').toUpperCase(),
        title: r.title || 'Offer',
        description: r.description || '',
        discountType: r.discountType === 'amount' ? 'amount' : 'percent',
        value: Number(r.value) || 10,
        minOrder: Number(r.minOrder) || 0,
        active: toBool(r.active, true),
      }));
    } else if (tab.canonical === 'Messages') {
      payload.messages = rows.map((r) => ({
        id: r.id || `msg-${Date.now()}`,
        tableId: r.tableId?.trim() || null,
        tableName: r.tableName || 'Guest',
        type: r.type || 'guest_message',
        senderName: r.senderName || 'Guest',
        text: r.text || '',
        createdAt: r.createdAt || new Date().toISOString(),
        read: toBool(r.read, true),
      }));
    }
  });

  return {
    title: meta.properties?.title || 'Google Sheet',
    payload,
    sheetsRead: matchedTabs.length,
  };
}
