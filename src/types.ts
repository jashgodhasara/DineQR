export type TableZone = 'dining' | 'lounge';
export type TableStatus = 'available' | 'occupied' | 'new_order';
export type OrderStatus = 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type OrderType = 'dine_in' | 'takeaway';
export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Swiggy' | 'Zomato';
export type StaffRole = 'Owner' | 'Manager' | 'Chef' | 'Waiter' | 'Cashier';
export type AppViewMode = 'owner' | 'manager' | 'customer';

export type QrScanMode = 'whatsapp' | 'sms' | 'menu';

export interface RestaurantSettings {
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
}

export interface TableMessage {
  id: string;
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
  name: string;
  category: string;
  price: number;
  isVeg: boolean;
  isChefSpecial: boolean;
  inStock: boolean;
  description: string;
  image?: string;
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
}

export interface Bill {
  id: string;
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
}

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  phone: string;
  shift: string;
  checkedIn: boolean;
  lastCheckIn: string | null;
  salary: number;
}

export interface Offer {
  id: string;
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
  name: string;
  phone: string;
  visits: number;
  totalSpent: number;
  lastVisit: string;
}

export interface AppState {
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
  tableId: string | null;
  tableName: string;
  orderNumber: string;
  status: OrderStatus | 'billed';
  title: string;
  message: string;
  createdAt: string;
}

export type ServerMessage =
  | { type: 'state:sync'; state: AppState }
  | { type: 'order:new'; order: Order; tableName: string }
  | { type: 'message:new'; message: TableMessage }
  | { type: 'order:status'; notification: ClientOrderNotification };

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

