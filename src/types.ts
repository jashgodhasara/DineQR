export type TableZone = 'dining' | 'lounge';
export type TableStatus = 'available' | 'occupied' | 'new_order';
export type OrderStatus = 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type OrderType = 'dine_in' | 'takeaway';
export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Swiggy' | 'Zomato';
export type StaffRole = 'Owner' | 'Manager' | 'Chef' | 'Waiter' | 'Cashier';
export type AppViewMode = 'owner' | 'manager' | 'customer';
export type QrScanMode = 'whatsapp' | 'sms' | 'menu';

export type UserRole = 'super_admin' | 'hotel_manager' | 'staff';
export type SubscriptionPlan = 'Trial' | 'Starter' | 'Growth' | 'Enterprise';
export type SubscriptionStatus = 'active' | 'expiring_soon' | 'suspended' | 'expired';

export interface AuthUser {
  id: string;
  hotelId: string | null;
  name: string;
  email: string;
  username: string;
  phone?: string;
  role: UserRole;
  staffTitle?: StaffRole;
  active: boolean;
  hasPassword?: boolean;
  createdAt: string;
}

export interface DeveloperStatus {
  needsSetup: boolean;
  developerEmail: string;
  demoEnabled: boolean;
}

export interface HotelFullData {
  hotel: HotelTenantSummary;
  users: AuthUser[];
  state: AppState;
  auditLogs: AuditLogEntry[];
}

export interface HotelTenant {
  id: string;
  name: string;
  city: string;
  address: string;
  ownerName: string;
  ownerEmail: string;
  phone: string;
  plan: SubscriptionPlan;
  subscriptionExpiresAt: string;
  status: 'active' | 'suspended';
  createdAt: string;
  lastCloudBackupAt: string;
}

export interface HotelTenantSummary extends HotelTenant {
  subscriptionStatus: SubscriptionStatus;
  daysRemaining: number;
  tableCount: number;
  menuCount: number;
  activeOrdersCount: number;
  billsCount: number;
  totalRevenue: number;
}

export interface AuditLogEntry {
  id: string;
  hotelId: string;
  actorName: string;
  actorRole: UserRole | 'guest' | 'system';
  action: string;
  entityType: 'order' | 'bill' | 'menu' | 'table' | 'hotel' | 'backup' | 'settings' | 'staff' | 'auth';
  entityId: string;
  summary: string;
  reason?: string;
  previousValue?: string;
  newValue?: string;
  createdAt: string;
}

export interface CloudBackupRecord {
  id: string;
  scope: 'all' | string;
  hotelName: string;
  provider: string;
  region: string;
  status: 'completed' | 'warning';
  sizeBytes: number;
  triggeredBy: string;
  createdAt: string;
}

export interface HotelSafetySummary {
  hotelId: string;
  provider: string;
  region: string;
  syncStatus: 'synced' | 'offline_queued';
  lastAutoBackupAt: string;
  lastManualBackupAt: string | null;
  localSnapshots: JsonBackupMeta[];
  cloudBackups: CloudBackupRecord[];
  auditLogs: AuditLogEntry[];
}

export interface SuperAdminOverview {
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
}

export interface RestaurantSettings {
  hotelId?: string;
  name: string;
  tagline: string;
  address: string;
  phone: string;
  whatsappNumber: string;
  qrMode: QrScanMode;
  publicAppUrl: string;
  gstin: string;
  gstRate: number;
  upiId: string;
  upiName: string;
  currencySymbol: string;
  heroImage: string;
  googleSheetUrl?: string;
  geofenceEnabled?: boolean;
  restaurantLat?: number | null;
  restaurantLng?: number | null;
  geofenceRadiusMeters?: number;
}

export interface TableMessage {
  id: string;
  hotelId?: string;
  tableId: string | null;
  tableName: string;
  type: 'scan' | 'order' | 'guest_message' | 'service_request';
  senderName: string;
  text: string;
  createdAt: string;
  read: boolean;
}

export interface TableEntity {
  id: string;
  hotelId?: string;
  number: number;
  name: string;
  zone: TableZone;
  capacity: number;
  baseCharge: number;
  status: TableStatus;
  pin: string | null;
  sessionStartedAt: string | null;
  customerName?: string;
  customerPhone?: string;
}

export interface MenuItem {
  id: string;
  hotelId?: string;
  name: string;
  category: string;
  price: number;
  isVeg: boolean;
  isChefSpecial: boolean;
  inStock: boolean;
  description: string;
  image?: string;
  deleted?: boolean;
  deletedAt?: string;
}

export interface OrderItem {
  menuItemId: string;
  name: string;
  price: number;
  qty: number;
  isVeg: boolean;
}

export interface Order {
  id: string;
  hotelId?: string;
  orderNumber: string;
  tableId: string | null;
  tableName: string;
  orderType: OrderType;
  customerName: string;
  customerPhone: string;
  cookingInstructions: string;
  items: OrderItem[];
  subtotal: number;
  status: OrderStatus;
  createdAt: string;
  billed: boolean;
  cancelReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
}

export interface Bill {
  id: string;
  hotelId?: string;
  billNumber: string;
  tableId: string | null;
  tableName: string;
  orderType: OrderType;
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  subtotal: number;
  discountType: 'amount' | 'percent';
  discountValue: number;
  discountAmount: number;
  extraChargeLabel: string;
  extraChargeAmount: number;
  taxAmount: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  includeUpiQr: boolean;
  settledAt: string;
  voided?: boolean;
  voidReason?: string;
  voidedAt?: string;
  voidedBy?: string;
}

export interface StaffMember {
  id: string;
  hotelId?: string;
  name: string;
  role: StaffRole;
  phone: string;
  shift: string;
  checkedIn: boolean;
  lastCheckIn: string | null;
  salary: number;
  presentDays?: number;
  attendanceDates?: string[];
  joinedAt?: string;
  notes?: string;
}

export interface Offer {
  id: string;
  hotelId?: string;
  code: string;
  title: string;
  description: string;
  discountType: 'percent' | 'amount';
  value: number;
  minOrder: number;
  active: boolean;
}

export interface CustomerRecord {
  id: string;
  hotelId?: string;
  name: string;
  phone: string;
  visits: number;
  totalSpent: number;
  lastVisit: string;
}

export interface AppState {
  hotelId?: string;
  tenant?: HotelTenantSummary;
  settings: RestaurantSettings;
  tables: TableEntity[];
  menu: MenuItem[];
  orders: Order[];
  bills: Bill[];
  staff: StaffMember[];
  offers: Offer[];
  customers: CustomerRecord[];
  messages: TableMessage[];
}

export interface ClientOrderNotification {
  id: string;
  hotelId?: string;
  tableId: string | null;
  tableName: string;
  orderNumber: string;
  status: OrderStatus | 'billed';
  title: string;
  message: string;
  createdAt: string;
}

export type ServerMessage =
  | { type: 'state:sync'; hotelId: string; state: AppState }
  | { type: 'order:new'; hotelId: string; order: Order; tableName: string }
  | { type: 'message:new'; hotelId: string; message: TableMessage }
  | { type: 'order:status'; hotelId: string; notification: ClientOrderNotification };

export type JsonCollectionName =
  | 'settings'
  | 'tables'
  | 'menu'
  | 'orders'
  | 'bills'
  | 'staff'
  | 'offers'
  | 'customers'
  | 'messages';

export interface JsonCollectionMeta {
  name: JsonCollectionName;
  fileName: string;
  recordCount: number;
  sizeBytes: number;
  updatedAt: string;
}

export interface JsonBackupMeta {
  fileName: string;
  label: string;
  sizeBytes: number;
  createdAt: string;
}

export interface JsonDatabaseSummary {
  engine: string;
  directory: string;
  totalFiles: number;
  totalRecords: number;
  totalSizeBytes: number;
  lastSavedAt: string;
  collections: JsonCollectionMeta[];
  backups: JsonBackupMeta[];
}

export type ToastKind = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  detail?: string;
}
