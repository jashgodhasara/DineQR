import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  BellRing,
  CalendarCheck,
  ChefHat,
  CreditCard,
  Database,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Percent,
  Plus,
  QrCode,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Tablet,
  UserCircle2,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useGoogleSheetsSync } from './hooks/useGoogleSheetsSync';
import { usePosStore } from './hooks/usePosStore';
import {
  apiRequest,
  getAuthToken,
  onUnauthorized,
  setActiveHotelHeader,
  setAuthToken,
} from './services/apiClient';
import { playOrderBell } from './utils/sound';
import type { AppViewMode, AuthUser, Bill, Order, TableEntity, UserRole } from './types';
import { BillModal } from './components/BillModal';
import { CustomerMenuView } from './components/CustomerMenuView';
import { DataSafetyView } from './components/DataSafetyView';
import { JsonDatabaseView } from './components/JsonDatabaseView';
import { type AuthSessionResponse, LoginScreen } from './components/LoginScreen';
import { MasterQrModal } from './components/MasterQrModal';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';
import { TableOrdersDrawer } from './components/TableOrdersDrawer';
import { TableQrModal } from './components/TableQrModal';
import { ToastContainer, useToasts } from './components/ToastContainer';
import {
  AccountSettingsView,
  AnalyticsView,
  CustomersView,
  MenuManagementView,
  MessagesView,
  OffersView,
  OperationsView,
  PaymentsView,
  QrStandeesView,
  StaffAttendanceView,
} from './components/DashboardViews';

type NavSection =
  | 'tables'
  | 'messages'
  | 'menu'
  | 'analytics'
  | 'operations'
  | 'staff'
  | 'attendance'
  | 'payments'
  | 'offers'
  | 'customers'
  | 'qr'
  | 'safety'
  | 'database'
  | 'account';

type NavGroup = 'Daily POS' | 'Manage Hotel' | 'Data & Settings';

interface NavItem {
  id: NavSection;
  label: string;
  group: NavGroup;
  icon: typeof LayoutGrid;
  managerAllowed: boolean;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'tables', label: 'Tables & Billing', group: 'Daily POS', icon: LayoutGrid, managerAllowed: true, roles: ['super_admin', 'hotel_manager', 'staff'] },
  { id: 'operations', label: 'Kitchen Queue', group: 'Daily POS', icon: ChefHat, managerAllowed: true, roles: ['super_admin', 'hotel_manager', 'staff'] },
  { id: 'messages', label: 'Guest Messages', group: 'Daily POS', icon: MessageCircle, managerAllowed: true, roles: ['super_admin', 'hotel_manager', 'staff'] },
  { id: 'payments', label: 'Bills & Payments', group: 'Daily POS', icon: CreditCard, managerAllowed: true, roles: ['super_admin', 'hotel_manager'] },

  { id: 'menu', label: 'Menu Items', group: 'Manage Hotel', icon: UtensilsCrossed, managerAllowed: false, roles: ['super_admin', 'hotel_manager'] },
  { id: 'qr', label: 'QR Standees', group: 'Manage Hotel', icon: QrCode, managerAllowed: true, roles: ['super_admin', 'hotel_manager'] },
  { id: 'analytics', label: 'Sales Reports', group: 'Manage Hotel', icon: BarChart3, managerAllowed: false, roles: ['super_admin', 'hotel_manager'] },
  { id: 'customers', label: 'Customers', group: 'Manage Hotel', icon: UserCircle2, managerAllowed: false, roles: ['super_admin', 'hotel_manager'] },
  { id: 'offers', label: 'Offers & Coupons', group: 'Manage Hotel', icon: Percent, managerAllowed: false, roles: ['super_admin', 'hotel_manager'] },
  { id: 'staff', label: 'Staff List', group: 'Manage Hotel', icon: Users, managerAllowed: false, roles: ['super_admin', 'hotel_manager'] },
  { id: 'attendance', label: 'Attendance', group: 'Manage Hotel', icon: CalendarCheck, managerAllowed: true, roles: ['super_admin', 'hotel_manager', 'staff'] },

  { id: 'safety', label: 'Backups & Audit Log', group: 'Data & Settings', icon: ShieldCheck, managerAllowed: true, roles: ['super_admin', 'hotel_manager'] },
  { id: 'database', label: 'JSON / Excel Data', group: 'Data & Settings', icon: Database, managerAllowed: false, roles: ['super_admin', 'hotel_manager'] },
  { id: 'account', label: 'Hotel Settings', group: 'Data & Settings', icon: Settings, managerAllowed: false, roles: ['super_admin', 'hotel_manager'] },
];

const NAV_GROUPS: NavGroup[] = ['Daily POS', 'Manage Hotel', 'Data & Settings'];

function getInitialRouteFromUrl(): {
  mode: AppViewMode;
  standaloneMenu: boolean;
  standaloneDatabase: boolean;
  tableId: string;
  hotelId: string;
} {
  if (typeof window === 'undefined') {
    return {
      mode: 'owner',
      standaloneMenu: false,
      standaloneDatabase: false,
      tableId: 'table-1',
      hotelId: 'hotel-annpurna',
    };
  }
  const pathname = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  const hotelParam = params.get('hotel') || 'hotel-annpurna';
  if (pathname === '/database') {
    return {
      mode: 'owner',
      standaloneMenu: false,
      standaloneDatabase: true,
      tableId: 'table-1',
      hotelId: hotelParam,
    };
  }
  const modeParam = params.get('mode');
  const tableParam = params.get('table');
  if (modeParam === 'menu') {
    return {
      mode: 'customer',
      standaloneMenu: true,
      standaloneDatabase: false,
      tableId: tableParam || 'table-1',
      hotelId: hotelParam,
    };
  }
  if (modeParam === 'manager') {
    return {
      mode: 'manager',
      standaloneMenu: false,
      standaloneDatabase: false,
      tableId: tableParam || 'table-1',
      hotelId: hotelParam,
    };
  }
  return {
    mode: 'owner',
    standaloneMenu: false,
    standaloneDatabase: false,
    tableId: tableParam || 'table-1',
    hotelId: hotelParam,
  };
}

export default function App() {
  const initialRoute = useMemo(() => getInitialRouteFromUrl(), []);
  const { toasts, pushToast, dismissToast } = useToasts();

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [inspectedHotelId, setInspectedHotelId] = useState<string | null>(null);
  const [savedAdminSession, setSavedAdminSession] = useState<{
    token: string;
    user: AuthUser;
  } | null>(null);

  const [viewMode, setViewMode] = useState<AppViewMode>(initialRoute.mode);
  const [standaloneMenu, setStandaloneMenu] = useState<boolean>(initialRoute.standaloneMenu);
  const [standaloneDatabase, setStandaloneDatabase] = useState<boolean>(
    initialRoute.standaloneDatabase
  );
  const [customerTableId, setCustomerTableId] = useState<string>(initialRoute.tableId);
  const [activeNav, setActiveNav] = useState<NavSection>(
    initialRoute.standaloneDatabase ? 'database' : 'tables'
  );
  const [floorMode, setFloorMode] = useState<'dine_in' | 'takeaway'>('dine_in');
  const [globalSearch, setGlobalSearch] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Active modals / drawers
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [qrModalTableId, setQrModalTableId] = useState<string | null>(null);
  const [showMasterQr, setShowMasterQr] = useState(false);
  const [serverAppUrl, setServerAppUrl] = useState<string>('');
  const [billingTarget, setBillingTarget] = useState<{
    table: TableEntity | null;
    orders: Order[];
    existingBill?: Bill | null;
  } | null>(null);

  useEffect(() => {
    onUnauthorized(() => {
      setAuthToken(null);
      setActiveHotelHeader(null);
      setAuthUser(null);
      setInspectedHotelId(null);
      setSavedAdminSession(null);
    });
    return () => onUnauthorized(null);
  }, []);

  useEffect(() => {
    fetch('/api/app-url')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.appUrl) setServerAppUrl(data.appUrl);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = getInitialRouteFromUrl();
      setStandaloneDatabase(next.standaloneDatabase);
      setStandaloneMenu(next.standaloneMenu);
      setViewMode(next.mode);
      if (next.standaloneDatabase) setActiveNav('database');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const defaultBaseUrl =
    serverAppUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const [showAddTable, setShowAddTable] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableZone, setNewTableZone] = useState<'dining' | 'lounge'>('dining');
  const [newTableCharge, setNewTableCharge] = useState('0');

  // Takeaway quick counter cart
  const [takeawayCustomer, setTakeawayCustomer] = useState('');
  const [takeawayPhone, setTakeawayPhone] = useState('');
  const [takeawayCart, setTakeawayCart] = useState<Record<string, number>>({});
  const [submittingTakeaway, setSubmittingTakeaway] = useState(false);

  const isPublicMenu = standaloneMenu && viewMode === 'customer';
  const activeHotelId = isPublicMenu
    ? initialRoute.hotelId
    : authUser?.role === 'super_admin'
      ? inspectedHotelId || initialRoute.hotelId
      : authUser?.hotelId || initialRoute.hotelId;
  const posEnabled =
    isPublicMenu ||
    Boolean(authUser && (authUser.role !== 'super_admin' || inspectedHotelId));

  useEffect(() => {
    if (authUser?.role === 'super_admin' && inspectedHotelId) {
      setActiveHotelHeader(inspectedHotelId);
    } else {
      setActiveHotelHeader(null);
    }
  }, [authUser, inspectedHotelId]);

  const store = usePosStore(soundEnabled, viewMode !== 'customer', {
    hotelId: activeHotelId,
    isPublicMenu,
    enabled: posEnabled,
    onToast: pushToast,
  });
  const sheetsSync = useGoogleSheetsSync(store.state);

  const { state, loading } = store;

  const handleLoginSuccess = (session: AuthSessionResponse) => {
    setAuthToken(session.token);
    setAuthUser(session.user);
    setInspectedHotelId(null);
    setSelectedTableId(null);
    setBillingTarget(null);
    setActiveHotelHeader(null);
    if (session.user.role === 'staff') {
      setViewMode('manager');
      setActiveNav('operations');
    } else {
      setViewMode('owner');
      setActiveNav(initialRoute.standaloneDatabase ? 'database' : 'tables');
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore signout error
    }
    setAuthToken(null);
    setActiveHotelHeader(null);
    setAuthUser(null);
    setInspectedHotelId(null);
    setSavedAdminSession(null);
    setSelectedTableId(null);
    setBillingTarget(null);
    pushToast('info', 'Signed out');
  };

  // Handle switching between Owner, Manager, and Customer QR Menu preview
  const handleSwitchMode = (next: AppViewMode, tableId?: string) => {
    setViewMode(next);
    setStandaloneMenu(false);
    if (tableId) setCustomerTableId(tableId);
    if (next === 'manager') {
      const currentAllowed = NAV_ITEMS.find((n) => n.id === activeNav)?.managerAllowed;
      if (!currentAllowed) setActiveNav('tables');
    }
  };

  // 1. Public Guest QR Menu Gate (no login required, strictly hotel_id scoped)
  if (isPublicMenu) {
    if (loading || !state) {
      return (
        <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
          <div className="text-center space-y-2">
            <div className="w-10 h-10 rounded-xl bg-orange-600 text-white font-display font-extrabold flex items-center justify-center mx-auto">
              QR
            </div>
            <p className="text-sm font-medium text-slate-600">Loading digital menu…</p>
          </div>
          <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        </div>
      );
    }
    return (
      <>
        <CustomerMenuView
          state={state}
          selectedTableId={customerTableId}
          onSelectTable={setCustomerTableId}
          standaloneMode={standaloneMenu}
          subscriptionBlocked={store.subscriptionBlocked}
          subscriptionMessage={store.subscriptionMessage}
          clientNotifications={store.clientNotifications}
          onDismissNotification={store.dismissClientNotification}
          onPlaceOrder={store.placeOrder}
          onNotifyScanned={store.notifyTableScanned}
          onSendMessage={store.sendGuestMessage}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // 2. Authentication Gate for Admin / Manager / Staff
  if (!authUser) {
    return (
      <>
        <LoginScreen onLoginSuccess={handleLoginSuccess} onToast={pushToast} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // 3. Super Admin Platform Dashboard (unless inspecting a specific hotel's POS)
  if (authUser.role === 'super_admin' && !inspectedHotelId) {
    return (
      <>
        <SuperAdminDashboard
          user={authUser}
          onInspectHotel={(hotelId) => {
            setInspectedHotelId(hotelId);
            setActiveHotelHeader(hotelId);
            setActiveNav('tables');
            setViewMode('owner');
          }}
          onImpersonateUser={(session) => {
            const adminToken = getAuthToken();
            if (adminToken && authUser.role === 'super_admin') {
              setSavedAdminSession({ token: adminToken, user: authUser });
            }
            handleLoginSuccess(session);
            pushToast(
              'success',
              `Signed in as ${session.user.name}`,
              `${session.user.email} (${session.user.role === 'hotel_manager' ? 'Hotel Owner' : 'Staff'})`
            );
          }}
          onLogout={handleLogout}
          onToast={pushToast}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (loading || !state) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-orange-600 text-white font-display font-extrabold flex items-center justify-center mx-auto">
            QR
          </div>
          <p className="text-sm font-medium text-slate-600">Loading hotel POS workspace…</p>
        </div>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // Render preview Customer Digital QR Menu when previewed from POS switcher
  if (viewMode === 'customer') {
    return (
      <>
        <CustomerMenuView
          state={state}
          selectedTableId={customerTableId}
          onSelectTable={setCustomerTableId}
          standaloneMode={false}
          subscriptionBlocked={store.subscriptionBlocked}
          subscriptionMessage={store.subscriptionMessage}
          onExitPreview={() => handleSwitchMode(authUser.role === 'staff' ? 'manager' : 'owner')}
          clientNotifications={store.clientNotifications}
          onDismissNotification={store.dismissClientNotification}
          onPlaceOrder={store.placeOrder}
          onNotifyScanned={store.notifyTableScanned}
          onSendMessage={store.sendGuestMessage}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Render full-window /database view when user navigates directly to /database
  if (standaloneDatabase && authUser.role !== 'staff') {
    return (
      <>
        <JsonDatabaseView
          state={state}
          sheetsSync={sheetsSync}
          standaloneWindow
          onExitStandalone={() => {
            setStandaloneDatabase(false);
            setActiveNav('tables');
            window.history.pushState({}, '', '/');
          }}
          onFetchSummary={store.getDatabaseSummary}
          onUpdateCollection={store.updateJsonCollection}
          onImportDatabase={store.importJsonDatabase}
          onImportExcel={store.importExcelDatabase}
          onCreateBackup={store.createJsonBackup}
          onRestoreBackup={store.restoreJsonBackup}
          onUpdateSettings={store.updateSettings}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const isStaffUser = authUser.role === 'staff';
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (!item.roles.includes(authUser.role)) return false;
    if (!isStaffUser && viewMode === 'manager') return item.managerAllowed;
    return true;
  });

  const diningTables = state.tables.filter((t) => t.zone === 'dining');
  const loungeTables = state.tables.filter((t) => t.zone === 'lounge');
  const newOrderCount = state.tables.filter((t) => t.status === 'new_order').length;
  const unreadMessagesCount = (state.messages || []).filter((m) => !m.read).length;
  const activeOrdersByTable = (tableId: string) =>
    state.orders.filter((o) => o.tableId === tableId && !o.billed && o.status !== 'cancelled');

  const takeawayOrders = state.orders.filter(
    (o) => o.orderType === 'takeaway' && !o.billed && o.status !== 'cancelled'
  );

  // Search filter across bills/customers when user types in top search bar
  const searchResults = globalSearch.trim()
    ? state.bills.filter((b) => {
        const q = globalSearch.toLowerCase();
        return (
          b.billNumber.toLowerCase().includes(q) ||
          b.customerName.toLowerCase().includes(q) ||
          b.customerPhone.toLowerCase().includes(q) ||
          b.tableName.toLowerCase().includes(q)
        );
      })
    : [];

  const selectedTable = selectedTableId
    ? state.tables.find((t) => t.id === selectedTableId) || null
    : null;

  const handleTableCardClick = async (table: TableEntity) => {
    if (table.status === 'available') {
      await store.startTable(table.id);
      setSelectedTableId(table.id);
    } else {
      setSelectedTableId(table.id);
    }
  };

  const handleOpenTableBill = (table: TableEntity) => {
    const orders = activeOrdersByTable(table.id);
    setSelectedTableId(null);
    setBillingTarget({ table, orders });
  };

  const handleCreateTakeaway = async () => {
    const items = Object.entries(takeawayCart)
      .filter(([, q]) => q > 0)
      .map(([menuItemId, qty]) => ({ menuItemId, qty }));
    if (items.length === 0) return;
    setSubmittingTakeaway(true);
    try {
      const order = await store.placeOrder({
        tableId: null,
        orderType: 'takeaway',
        customerName: takeawayCustomer.trim() || 'Takeaway Guest',
        customerPhone: takeawayPhone.trim(),
        cookingInstructions: 'Pack for takeaway',
        bypassPin: true,
        items,
      });
      setTakeawayCart({});
      setTakeawayCustomer('');
      setTakeawayPhone('');
      setBillingTarget({ table: null, orders: [order] });
    } finally {
      setSubmittingTakeaway(false);
    }
  };

  const handleAddTableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await store.addTable({
      name: newTableName.trim() || `Table ${state.tables.length + 1}`,
      zone: newTableZone,
      capacity: newTableZone === 'lounge' ? 12 : 4,
      baseCharge: Number(newTableCharge) || 0,
    });
    setNewTableName('');
    setNewTableCharge('0');
    setShowAddTable(false);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex text-slate-900">
      {/* Dark Charcoal Sidebar matching the video's clean restaurant POS layout */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-[#15181F] text-slate-300 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-600 text-white font-display font-extrabold text-xs flex items-center justify-center">
              QR
            </div>
            <span className="font-display font-bold text-white text-base tracking-tight whitespace-nowrap">
              DineQR
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white p-1"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {NAV_GROUPS.map((group) => {
            const items = visibleNavItems.filter((item) => item.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="space-y-1">
                <div className="px-3 text-[11px] font-semibold text-slate-500">
                  {group}
                </div>
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveNav(item.id);
                        setMobileSidebarOpen(false);
                        if (item.id === 'database') {
                          window.history.pushState({}, '', '/database');
                        } else if (window.location.pathname === '/database') {
                          window.history.pushState({}, '', '/');
                        }
                      }}
                      className={`w-full h-9 px-3 rounded-xl flex items-center justify-between text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-orange-600 text-white shadow-xs'
                          : 'text-slate-300 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'tables' && newOrderCount > 0 && (
                        <span
                          className={`font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                            active ? 'bg-white/20 text-white' : 'bg-blue-600 text-white'
                          }`}
                        >
                          {newOrderCount}
                        </span>
                      )}
                      {item.id === 'messages' && unreadMessagesCount > 0 && (
                        <span
                          className={`font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                            active ? 'bg-white/20 text-white' : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {unreadMessagesCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Bottom Profile Summary + Sign Out */}
        <div className="p-4 border-t border-white/10 shrink-0 space-y-2.5">
          <div>
            <div className="text-xs font-semibold text-white truncate">{authUser.name}</div>
            <div className="text-[11px] text-slate-400 truncate">
              {state.settings.name} ·{' '}
              {authUser.role === 'super_admin'
                ? 'Super Admin'
                : authUser.role === 'staff'
                  ? 'Kitchen / Staff'
                  : viewMode === 'manager'
                    ? 'Manager View'
                    : 'Hotel Owner'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full h-8 px-3 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
        />
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Header Bar (3 balanced zones) */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          {/* Left: Hamburger + Restaurant Title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display font-bold text-slate-900 text-base truncate whitespace-nowrap">
              {state.settings.name}
            </span>
          </div>

          {/* Center: Bill / Customer Search */}
          {!isStaffUser ? (
            <div className="relative hidden md:block w-full max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search bill # / customer / phone"
                className="w-full h-9 pl-10 pr-4 rounded-xl bg-slate-100/80 border border-transparent focus:bg-white focus:border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              {globalSearch.trim() && (
                <div className="absolute left-0 right-0 top-11 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40">
                  {searchResults.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-slate-500">No matching bills found</div>
                  ) : (
                    searchResults.slice(0, 5).map((bill) => (
                      <button
                        key={bill.id}
                        type="button"
                        onClick={() => {
                          setGlobalSearch('');
                          setBillingTarget({ table: null, orders: [], existingBill: bill });
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between border-b border-slate-100 last:border-b-0 cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            {bill.billNumber} · {bill.customerName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {bill.tableName} · {bill.paymentMethod}
                          </div>
                        </div>
                        <span className="font-mono-num text-xs font-bold text-slate-900">
                          {state.settings.currencySymbol}
                          {bill.grandTotal}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="hidden md:block text-xs font-semibold text-slate-500">
              Kitchen &amp; Floor Operations Mode
            </div>
          )}

          {/* Right: Order Bell Control + Master All-in-One Website QR Code */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSoundEnabled(true);
                playOrderBell();
              }}
              title="Test restaurant order bell sound"
              className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                newOrderCount > 0 && soundEnabled
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <BellRing className={`w-3.5 h-3.5 ${newOrderCount > 0 && soundEnabled ? 'animate-bounce' : ''}`} />
              <span>{newOrderCount > 0 && soundEnabled ? 'Bell Ringing' : 'Test Bell'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'Mute order bell' : 'Enable order bell'}
              aria-label={soundEnabled ? 'Mute order bell' : 'Enable order bell'}
              className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                soundEnabled
                  ? 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  : 'border-red-200 bg-red-50 text-red-600'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowMasterQr(true)}
              className="h-9 px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5" />
              Website QR
            </button>
          </div>
        </header>

        {/* Super Admin / Developer Inspection or User-Login Preview Banner */}
        {((authUser.role === 'super_admin' && inspectedHotelId) || savedAdminSession) && (
          <div className="bg-[#15181F] text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span>
              {savedAdminSession ? (
                <>
                  Admin Signed In As: <strong>{authUser.name}</strong>{' '}
                  <span className="font-mono-num text-slate-300">({authUser.email})</span>
                </>
              ) : (
                <>
                  Viewing Restaurant POS: <strong>{state.settings.name}</strong>{' '}
                  <span className="font-mono-num text-slate-400">({inspectedHotelId})</span>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={async () => {
                if (savedAdminSession) {
                  try {
                    await apiRequest('/api/auth/logout', { method: 'POST' });
                  } catch {
                    // ignore token revoke failure
                  }
                  setAuthToken(savedAdminSession.token);
                  setAuthUser(savedAdminSession.user);
                  setSavedAdminSession(null);
                  setActiveHotelHeader(null);
                  setInspectedHotelId(null);
                  setSelectedTableId(null);
                  setBillingTarget(null);
                  pushToast('info', 'Returned to Developer Console');
                  return;
                }
                setInspectedHotelId(null);
                setActiveHotelHeader(null);
              }}
              className="h-7 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Developer Console
            </button>
          </div>
        )}

        {/* Quick Action Strip: Jump straight to Tables, Kitchen, or Guest QR Menu */}
        <div className="bg-white/80 border-b border-slate-200/80 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setViewMode(isStaffUser ? 'manager' : 'owner');
                setActiveNav('tables');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeNav === 'tables'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Tables &amp; Billing
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode(isStaffUser ? 'manager' : 'owner');
                setActiveNav('operations');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeNav === 'operations'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Tablet className="w-3.5 h-3.5" />
              Kitchen Queue
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('customer', 'table-1')}
              className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5 text-orange-600" />
              Preview Guest QR Menu
            </button>
          </div>

          <div className="text-xs text-slate-500 flex items-center gap-2 tabular-nums">
            <span>Table 1 PIN:</span>
            <span className="font-mono-num font-bold text-slate-900">
              {state.tables.find((t) => t.id === 'table-1')?.pin || 'Locked'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {state.tables.filter((t) => t.status !== 'available').length} active tables
            </span>
          </div>
        </div>

        {/* Subscription Status / Trial & Renewal Alert Banner */}
        {state.tenant &&
          (state.tenant.subscriptionStatus !== 'active' || state.tenant.plan === 'Trial') && (
            <div
              className={`px-4 sm:px-6 py-2.5 border-b text-xs flex flex-wrap items-center justify-between gap-3 ${
                state.tenant.subscriptionStatus === 'expiring_soon'
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : state.tenant.subscriptionStatus === 'active' && state.tenant.plan === 'Trial'
                    ? 'bg-slate-100 border-slate-200 text-slate-800'
                    : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {state.tenant.subscriptionStatus === 'expiring_soon'
                    ? `${state.tenant.plan === 'Trial' ? 'Trial Ending Soon' : 'Subscription Renewal Alert'}: Your ${state.tenant.plan} plan expires in ${state.tenant.daysRemaining} day(s). Renew soon to avoid QR ordering interruption.`
                    : state.tenant.subscriptionStatus === 'active' && state.tenant.plan === 'Trial'
                      ? `Free Trial Active: ${state.tenant.daysRemaining} day(s) remaining on your trial access.`
                      : state.tenant.subscriptionStatus === 'suspended'
                        ? `Account Suspended: Guest QR ordering is paused for ${state.settings.name}. Contact your platform administrator to reactivate.`
                        : `Subscription Expired: Please renew your ${state.tenant.plan} plan to restore live Guest QR ordering.`}
                </span>
              </div>
              <span className="font-mono-num font-bold">
                Plan: {state.tenant.plan}
              </span>
            </div>
          )}

        {/* Live Incoming Order & Message Notification Banners (Real-time WebSocket Toast) */}
        {store.alerts.length > 0 && (
          <div className="px-4 sm:px-6 pt-4 space-y-2">
            {store.alerts.map((alert) => (
              <div
                key={alert.id}
                className={`${
                  alert.kind === 'order' ? 'bg-blue-600' : 'bg-emerald-700'
                } text-white rounded-xl px-4 py-3 shadow-md flex flex-wrap items-center justify-between gap-3`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Bell className="w-4 h-4 shrink-0" />
                  <div className="text-sm truncate">
                    <span className="font-bold">{alert.title}</span>
                    <span className="text-white/85 ml-2 text-xs">{alert.detail}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (alert.kind === 'message') {
                        setActiveNav('messages');
                      } else {
                        const target = state.tables.find((t) => t.name === alert.tableName);
                        if (target) {
                          setActiveNav('tables');
                          setSelectedTableId(target.id);
                        }
                      }
                      store.dismissAlert(alert.id);
                    }}
                    className="h-8 px-3 rounded-lg bg-white text-slate-900 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                  >
                    {alert.kind === 'message' ? 'Open Messages' : 'View Order'}
                  </button>
                  <button
                    type="button"
                    onClick={() => store.dismissAlert(alert.id)}
                    aria-label="Dismiss notification"
                    className="p-1 text-white/80 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Active Main Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto">
          {activeNav === 'tables' && (
            <div className="space-y-7">
              {/* Tables Header + Dine-In / Takeaway Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-baseline gap-3">
                  <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Tables</h1>
                  <span className="text-xs text-slate-500 font-mono-num">
                    {diningTables.length} tables · {loungeTables.length} lounges
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
                    <button
                      type="button"
                      onClick={() => setFloorMode('dine_in')}
                      className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        floorMode === 'dine_in'
                          ? 'bg-orange-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Dine-In
                    </button>
                    <button
                      type="button"
                      onClick={() => setFloorMode('takeaway')}
                      className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        floorMode === 'takeaway'
                          ? 'bg-orange-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Takeaway ({takeawayOrders.length})
                    </button>
                  </div>

                  {!isStaffUser && viewMode === 'owner' && floorMode === 'dine_in' && (
                    <button
                      type="button"
                      onClick={() => setShowAddTable((v) => !v)}
                      className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      Add Table
                    </button>
                  )}
                </div>
              </div>

              {showAddTable && floorMode === 'dine_in' && (
                <form
                  onSubmit={handleAddTableSubmit}
                  className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3"
                >
                  <input
                    value={newTableName}
                    onChange={(e) => setNewTableName(e.target.value)}
                    placeholder={`Table ${state.tables.length + 1}`}
                    className="h-9 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                  />
                  <select
                    value={newTableZone}
                    onChange={(e) => setNewTableZone(e.target.value as 'dining' | 'lounge')}
                    className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="dining">Main Dining Table</option>
                    <option value="lounge">Signature Lounge / Room</option>
                  </select>
                  {newTableZone === 'lounge' && (
                    <input
                      type="number"
                      min="0"
                      value={newTableCharge}
                      onChange={(e) => setNewTableCharge(e.target.value)}
                      placeholder="Base charge ₹"
                      className="w-36 h-9 px-3 rounded-lg border border-slate-200 text-sm font-mono-num"
                    />
                  )}
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    Save Table
                  </button>
                </form>
              )}

              {floorMode === 'dine_in' ? (
                <>
                  {/* Main Dining Tables Grid (matching the video's clean 4-5 column table cards) */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    {diningTables.map((table) => {
                      const orders = activeOrdersByTable(table.id);
                      const runningAmt = orders.reduce((s, o) => s + o.subtotal, 0);
                      const isNew = table.status === 'new_order';
                      const isOccupied = table.status === 'occupied';

                      return (
                        <div
                          key={table.id}
                          onClick={() => handleTableCardClick(table)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') handleTableCardClick(table);
                          }}
                          className={`group relative rounded-2xl p-4 min-h-[132px] flex flex-col justify-between transition-all cursor-pointer select-none ${
                            isNew
                              ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/25 ring-2 ring-blue-300'
                              : isOccupied
                                ? 'bg-white border-2 border-orange-300 text-slate-900 shadow-xs hover:border-orange-400'
                                : 'bg-white border border-slate-200 text-slate-900 hover:border-slate-300 hover:bg-slate-50/40'
                          }`}
                        >
                          {/* Top row: Table name + close X when active */}
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-display font-bold text-base leading-tight">
                                {table.name}
                              </div>
                              <div
                                className={`text-[11px] font-semibold mt-1 tracking-wide ${
                                  isNew
                                    ? 'text-blue-100'
                                    : isOccupied
                                      ? 'text-orange-600'
                                      : 'text-slate-400'
                                }`}
                              >
                                {isNew ? 'NEW ORDER' : isOccupied ? 'OCCUPIED' : 'AVAILABLE'}
                              </div>
                            </div>

                            {!isStaffUser && (isNew || isOccupied) && (
                              <button
                                type="button"
                                title="Release table session"
                                aria-label={`Close ${table.name} session`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  store.closeTable(table.id);
                                }}
                                className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                                  isNew
                                    ? 'bg-white/20 hover:bg-red-500 text-white'
                                    : 'bg-red-50 hover:bg-red-500 text-red-500 hover:text-white'
                                }`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Running total indicator when items exist */}
                          {runningAmt > 0 && (
                            <div
                              className={`font-mono-num text-sm font-bold my-1 ${
                                isNew ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {state.settings.currencySymbol}
                              {runningAmt}
                              <span
                                className={`text-[11px] font-normal ml-1.5 ${
                                  isNew ? 'text-blue-100' : 'text-slate-500'
                                }`}
                              >
                                ({orders.length} KOT)
                              </span>
                            </div>
                          )}

                          {/* Bottom row: Lock + 3-digit PIN + Direct Scannable QR & Bill actions on EVERY table */}
                          <div className="flex items-center justify-between gap-2 pt-2">
                            <div
                              className={`inline-flex items-center gap-1.5 text-xs font-mono-num font-bold ${
                                isNew
                                  ? 'text-white'
                                  : isOccupied
                                    ? 'text-slate-800'
                                    : 'text-slate-400'
                              }`}
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>{table.pin || 'Tap to unlock'}</span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                title={`Show scannable QR Code for ${table.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setQrModalTableId(table.id);
                                }}
                                className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                  isNew
                                    ? 'bg-white/20 hover:bg-white/30 text-white'
                                    : 'bg-slate-100 hover:bg-orange-100 text-slate-700 hover:text-orange-700'
                                }`}
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>QR</span>
                              </button>
                              {!isStaffUser && (isNew || isOccupied) && (
                                <button
                                  type="button"
                                  title="Show Bill & UPI QR"
                                  disabled={runningAmt === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenTableBill(table);
                                  }}
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 ${
                                    isNew
                                      ? 'bg-white text-blue-700 hover:bg-blue-50'
                                      : 'bg-orange-600 hover:bg-orange-700 text-white'
                                  }`}
                                >
                                  <ReceiptText className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Signature Lounge & Meeting Rooms Section (seen in the video!) */}
                  <section className="space-y-3.5 pt-2">
                    <div className="flex items-baseline justify-between">
                      <h2 className="text-base font-bold text-slate-900">
                        Signature Lounge & Meeting Rooms
                      </h2>
                      <span className="text-xs text-slate-500">Private rooms with base booking charge</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {loungeTables.map((room) => {
                        const orders = activeOrdersByTable(room.id);
                        const runningAmt =
                          orders.reduce((s, o) => s + o.subtotal, 0) +
                          (room.status !== 'available' ? room.baseCharge : 0);
                        const isNew = room.status === 'new_order';
                        const isOccupied = room.status === 'occupied';

                        return (
                          <div
                            key={room.id}
                            onClick={() => handleTableCardClick(room)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') handleTableCardClick(room);
                            }}
                            className={`rounded-2xl p-4 min-h-[124px] flex flex-col justify-between transition-all cursor-pointer ${
                              isNew
                                ? 'bg-blue-600 text-white shadow-lg'
                                : isOccupied
                                  ? 'bg-white border-2 border-orange-300 text-slate-900'
                                  : 'bg-white border border-slate-200 text-slate-900 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-start justify-between">
                              <div>
                                <div className="font-display font-bold text-base">{room.name}</div>
                                <div
                                  className={`text-[11px] font-semibold mt-0.5 ${
                                    isNew
                                      ? 'text-blue-100'
                                      : isOccupied
                                        ? 'text-orange-600'
                                        : 'text-slate-400'
                                  }`}
                                >
                                  {isNew ? 'NEW ORDER' : isOccupied ? 'OCCUPIED' : 'AVAILABLE'} · Seats {room.capacity}
                                </div>
                              </div>
                              <span
                                className={`font-mono-num text-xs font-bold ${
                                  isNew ? 'text-white' : 'text-slate-700'
                                }`}
                              >
                                {state.settings.currencySymbol}
                                {room.baseCharge}
                              </span>
                            </div>

                            <div className="flex items-center justify-between pt-3 gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-mono-num font-bold ${
                                  isNew ? 'text-white' : isOccupied ? 'text-slate-800' : 'text-slate-400'
                                }`}
                              >
                                <Lock className="w-3.5 h-3.5" />
                                {room.pin || 'Tap to reserve'}
                              </span>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  title={`Show scannable QR Code for ${room.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setQrModalTableId(room.id);
                                  }}
                                  className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                                    isNew
                                      ? 'bg-white/20 text-white'
                                      : 'bg-slate-100 hover:bg-orange-100 text-slate-700 hover:text-orange-700'
                                  }`}
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                  QR
                                </button>
                                {(isNew || isOccupied) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenTableBill(room);
                                    }}
                                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                                      isNew
                                        ? 'bg-white text-blue-700'
                                        : 'bg-orange-600 text-white hover:bg-orange-700'
                                    }`}
                                  >
                                    Bill {state.settings.currencySymbol}
                                    {runningAmt}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </>
              ) : (
                /* Takeaway Counter Billing View */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h2 className="text-sm font-bold text-slate-900">Quick Takeaway Order</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        value={takeawayCustomer}
                        onChange={(e) => setTakeawayCustomer(e.target.value)}
                        placeholder="Customer Name"
                        className="h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                      <input
                        value={takeawayPhone}
                        onChange={(e) => setTakeawayPhone(e.target.value)}
                        placeholder="Phone (optional)"
                        className="h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                      />
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-80 overflow-y-auto">
                      {state.menu
                        .filter((m) => !m.deleted && m.inStock)
                        .map((item) => {
                          const qty = takeawayCart[item.id] || 0;
                          return (
                            <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                              <div>
                                <div className="text-sm font-medium text-slate-900">{item.name}</div>
                                <div className="text-xs text-slate-500 font-mono-num">
                                  {state.settings.currencySymbol}
                                  {item.price} · {item.category}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                {qty > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTakeawayCart((c) => {
                                        const next = (c[item.id] || 0) - 1;
                                        const copy = { ...c };
                                        if (next <= 0) delete copy[item.id];
                                        else copy[item.id] = next;
                                        return copy;
                                      })
                                    }
                                    className="w-7 h-7 rounded-md border border-slate-200 font-bold text-slate-700 cursor-pointer"
                                  >
                                    −
                                  </button>
                                )}
                                {qty > 0 && (
                                  <span className="w-6 text-center font-mono-num text-xs font-bold">
                                    {qty}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTakeawayCart((c) => ({ ...c, [item.id]: (c[item.id] || 0) + 1 }))
                                  }
                                  className="h-7 px-2.5 rounded-md bg-orange-600 text-white text-xs font-semibold cursor-pointer"
                                >
                                  + Add
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                    <button
                      type="button"
                      disabled={
                        submittingTakeaway ||
                        Object.values(takeawayCart).reduce((s, q) => s + q, 0) === 0
                      }
                      onClick={handleCreateTakeaway}
                      className="w-full h-11 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      Create Takeaway & Print UPI Bill
                    </button>
                  </div>

                  <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h2 className="text-sm font-bold text-slate-900">Active Takeaway Pickups</h2>
                    {takeawayOrders.length === 0 ? (
                      <p className="text-xs text-slate-500 py-8 text-center">
                        No open takeaway orders right now.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {takeawayOrders.map((ord) => (
                          <div
                            key={ord.id}
                            className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="text-sm font-bold text-slate-900">
                                {ord.tableName} · {ord.customerName}
                              </div>
                              <div className="text-xs text-slate-500 font-mono-num">
                                {ord.items.reduce((s, i) => s + i.qty, 0)} items ·{' '}
                                {state.settings.currencySymbol}
                                {ord.subtotal}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setBillingTarget({ table: null, orders: [ord] })}
                              className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                            >
                              Settle Bill
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeNav === 'menu' && (
            <MenuManagementView
              state={state}
              onAdd={store.addMenuItem}
              onUpdate={store.updateMenuItem}
              onDelete={store.deleteMenuItem}
            />
          )}

          {activeNav === 'operations' && (
            <OperationsView
              state={state}
              onUpdateOrderStatus={store.updateOrderStatus}
              onOpenTakeawayBill={(order) => setBillingTarget({ table: null, orders: [order] })}
            />
          )}

          {activeNav === 'analytics' && <AnalyticsView state={state} />}

          {(activeNav === 'staff' || activeNav === 'attendance') && (
            <StaffAttendanceView
              state={state}
              mode={activeNav}
              onAddStaff={store.addStaff}
              onUpdateStaff={!isStaffUser ? store.updateStaff : undefined}
              onDeleteStaff={!isStaffUser ? store.deleteStaff : undefined}
              onToggleAttendance={store.toggleAttendance}
            />
          )}

          {activeNav === 'payments' && (
            <PaymentsView
              state={state}
              onInspectBill={(bill) => setBillingTarget({ table: null, orders: [], existingBill: bill })}
              onVoidBill={!isStaffUser ? store.voidBill : undefined}
            />
          )}

          {activeNav === 'offers' && (
            <OffersView
              state={state}
              onAddOffer={store.addOffer}
              onToggleOffer={store.toggleOffer}
            />
          )}

          {activeNav === 'customers' && <CustomersView state={state} />}

          {activeNav === 'messages' && (
            <MessagesView
              state={state}
              onMarkAllRead={store.markMessagesRead}
              onOpenTable={(tableId) => {
                setActiveNav('tables');
                setSelectedTableId(tableId);
              }}
            />
          )}

          {activeNav === 'qr' && (
            <QrStandeesView
              state={state}
              defaultBaseUrl={defaultBaseUrl}
              onOpenCustomerMenu={(tableId) => handleSwitchMode('customer', tableId)}
              onStartTable={store.startTable}
              onUpdateSettings={store.updateSettings}
              onOpenMasterQr={() => setShowMasterQr(true)}
              onOpenAccountSettings={
                viewMode === 'owner' ? () => setActiveNav('account') : undefined
              }
            />
          )}

          {activeNav === 'safety' && (
            <DataSafetyView
              state={state}
              connected={store.connected}
              onFetchSafety={store.getSafetySummary}
              onTriggerBackup={store.triggerHotelBackup}
              onOpenDatabaseConsole={() => setActiveNav('database')}
              onToast={pushToast}
            />
          )}

          {activeNav === 'database' && (
            <JsonDatabaseView
              state={state}
              sheetsSync={sheetsSync}
              onFetchSummary={store.getDatabaseSummary}
              onUpdateCollection={store.updateJsonCollection}
              onImportDatabase={store.importJsonDatabase}
              onImportExcel={store.importExcelDatabase}
              onCreateBackup={store.createJsonBackup}
              onRestoreBackup={store.restoreJsonBackup}
              onUpdateSettings={store.updateSettings}
            />
          )}

          {activeNav === 'account' && (
            <AccountSettingsView
              state={state}
              onUpdateSettings={store.updateSettings}
              onResetDemo={store.resetDemo}
            />
          )}
        </main>
      </div>

      {/* Table Session & Live Orders Slide-Over Drawer */}
      {selectedTable && (
        <TableOrdersDrawer
          table={selectedTable}
          tables={state.tables}
          orders={activeOrdersByTable(selectedTable.id)}
          menu={state.menu}
          settings={state.settings}
          canChangeTable={authUser.role === 'hotel_manager' || authUser.role === 'super_admin'}
          onClose={() => setSelectedTableId(null)}
          onRegeneratePin={store.regeneratePin}
          onAcknowledge={store.acknowledgeTable}
          onCloseSession={store.closeTable}
          onTransferTable={async (sourceId, targetId) => {
            const moved = await store.transferTable(sourceId, targetId);
            setSelectedTableId(moved.id);
            return moved;
          }}
          onUpdateOrderStatus={store.updateOrderStatus}
          onWaiterAddOrder={store.placeOrder}
          onOpenBill={() => handleOpenTableBill(selectedTable)}
          onOpenCustomerMenu={(tableId) => {
            setSelectedTableId(null);
            handleSwitchMode('customer', tableId);
          }}
        />
      )}

      {/* All-in-One Master Website QR Code Modal */}
      {showMasterQr && (
        <MasterQrModal
          settings={state.settings}
          defaultBaseUrl={defaultBaseUrl}
          onClose={() => setShowMasterQr(false)}
          onUpdateSettings={store.updateSettings}
          onOpenGuestMenu={() => handleSwitchMode('customer', customerTableId)}
        />
      )}

      {/* Direct Table Scannable QR Code Modal (Website Menu / WhatsApp / SMS) */}
      {qrModalTableId && (() => {
        const modalTable = state.tables.find((t) => t.id === qrModalTableId);
        if (!modalTable) return null;
        return (
          <TableQrModal
            table={modalTable}
            settings={state.settings}
            defaultBaseUrl={defaultBaseUrl}
            onClose={() => setQrModalTableId(null)}
            onUpdateSettings={store.updateSettings}
            onOpenCustomerMenu={(tableId) => handleSwitchMode('customer', tableId)}
          />
        );
      })()}

      {/* Bill & Dynamic UPI Pay QR Thermal Receipt Modal */}
      {billingTarget && (
        <BillModal
          settings={state.settings}
          table={billingTarget.table}
          orders={billingTarget.orders}
          offers={state.offers}
          existingBill={billingTarget.existingBill || null}
          onClose={() => setBillingTarget(null)}
          onSettle={store.settleBill}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
