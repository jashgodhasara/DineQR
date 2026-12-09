import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CheckCircle2,
  ChefHat,
  Clock,
  Crosshair,
  Lock,
  MapPin,
  MessageCircle,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { AppState, ClientOrderNotification, MenuItem, Order, TableEntity } from '../types';
import {
  calculateDistanceMeters,
  clampGeofenceRadius,
  DEFAULT_GEOFENCE_RADIUS_METERS,
  formatDistanceLabel,
  isValidLatitude,
  isValidLongitude,
} from '../utils/geo';
import { VegMark } from './VegMark';

interface CustomerMenuViewProps {
  state: AppState;
  selectedTableId: string;
  onSelectTable: (tableId: string) => void;
  standaloneMode: boolean;
  subscriptionBlocked?: boolean;
  subscriptionMessage?: string | null;
  onExitPreview?: () => void;
  clientNotifications?: ClientOrderNotification[];
  onDismissNotification?: (id: string) => void;
  onPlaceOrder: (payload: {
    tableId: string;
    orderType: 'dine_in';
    customerName: string;
    customerPhone: string;
    cookingInstructions: string;
    pin: string;
    customerLat?: number;
    customerLng?: number;
    items: { menuItemId: string; qty: number }[];
  }) => Promise<Order>;
  onNotifyScanned?: (tableId: string) => Promise<unknown>;
  onSendMessage?: (payload: {
    tableId: string | null;
    senderName: string;
    text: string;
    type?: 'guest_message' | 'service_request';
  }) => Promise<unknown>;
}

export function CustomerMenuView({
  state,
  selectedTableId,
  onSelectTable,
  standaloneMode,
  subscriptionBlocked = false,
  subscriptionMessage = null,
  onExitPreview,
  clientNotifications = [],
  onDismissNotification,
  onPlaceOrder,
  onNotifyScanned,
  onSendMessage,
}: CustomerMenuViewProps) {
  const { settings, menu, tables, orders } = state;

  const currentTable: TableEntity =
    tables.find((t) => t.id === selectedTableId) || tables[0];

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(menu.filter((m) => !m.deleted && m.inStock).map((m) => m.category))
    );
    return ['All', ...unique];
  }, [menu]);

  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [sheetStep, setSheetStep] = useState<'closed' | 'cart' | 'checkout'>('closed');

  // Checkout form fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [cookingNotes, setCookingNotes] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);
  const [quickMsgText, setQuickMsgText] = useState('');
  const [msgSentBanner, setMsgSentBanner] = useState<string | null>(null);
  const scannedNotifiedRef = useRef<string | null>(null);

  // Nearby GPS geofence verification state
  const geofenceActive = Boolean(
    settings.geofenceEnabled &&
      isValidLatitude(settings.restaurantLat) &&
      isValidLongitude(settings.restaurantLng)
  );
  const allowedRadiusMeters = clampGeofenceRadius(
    settings.geofenceRadiusMeters,
    DEFAULT_GEOFENCE_RADIUS_METERS
  );
  const [locationStatus, setLocationStatus] = useState<
    'idle' | 'checking' | 'verified' | 'too_far' | 'denied' | 'unavailable'
  >('idle');
  const [customerCoords, setCustomerCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);

  const verifyLocation = useCallback(() => {
    if (
      !geofenceActive ||
      !isValidLatitude(settings.restaurantLat) ||
      !isValidLongitude(settings.restaurantLng)
    ) {
      setLocationStatus('idle');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationStatus('unavailable');
      return;
    }
    const targetLat = settings.restaurantLat;
    const targetLng = settings.restaurantLng;
    setLocationStatus('checking');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const dist = Math.round(calculateDistanceMeters(lat, lng, targetLat, targetLng));
        setCustomerCoords({ lat, lng });
        setDistanceMeters(dist);
        setLocationStatus(dist <= allowedRadiusMeters ? 'verified' : 'too_far');
      },
      (err) => {
        setCustomerCoords(null);
        setDistanceMeters(null);
        setLocationStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }, [geofenceActive, settings.restaurantLat, settings.restaurantLng, allowedRadiusMeters]);

  useEffect(() => {
    if (geofenceActive) {
      verifyLocation();
    } else {
      setLocationStatus('idle');
      setCustomerCoords(null);
      setDistanceMeters(null);
    }
  }, [geofenceActive, verifyLocation]);

  // Automatically notify dashboard Messages feed when guest opens this table via QR scan
  useEffect(() => {
    if (standaloneMode && currentTable?.id && onNotifyScanned && scannedNotifiedRef.current !== currentTable.id) {
      scannedNotifiedRef.current = currentTable.id;
      onNotifyScanned(currentTable.id).catch(() => {});
    }
  }, [standaloneMode, currentTable?.id, onNotifyScanned]);

  const handleQuickServiceMsg = async (text: string, type: 'service_request' | 'guest_message' = 'service_request') => {
    if (!onSendMessage || !text.trim()) return;
    await onSendMessage({
      tableId: currentTable?.id || null,
      senderName: customerName.trim() || `${currentTable?.name || 'Table'} Guest`,
      text: text.trim(),
      type,
    });
    setQuickMsgText('');
    setMsgSentBanner(`Sent to staff: "${text.trim()}"`);
    setTimeout(() => setMsgSentBanner(null), 2600);
  };

  const buildOrderWhatsAppHref = (order: Order) => {
    const digits = (settings.whatsappNumber || settings.phone || '919835100290').replace(/\D/g, '');
    const itemsText = order.items
      .map((i) => `- ${i.name} x${i.qty} (${settings.currencySymbol}${i.price * i.qty})`)
      .join('\n');
    const body = `*New Order — ${order.tableName}* (${order.orderNumber})\nGuest: ${order.customerName}\n${itemsText}\n*Total: ${settings.currencySymbol}${order.subtotal}*${
      order.cookingInstructions ? `\nNote: ${order.cookingInstructions}` : ''
    }`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(body)}`;
  };

  // Track live orders placed at this table (also keep recently served/completed order visible)
  const tableLiveOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.tableId === currentTable?.id && o.status !== 'cancelled' && !o.billed
      ),
    [orders, currentTable?.id]
  );

  const tableNotifications = useMemo(
    () => clientNotifications.filter((n) => n.tableId === currentTable?.id),
    [clientNotifications, currentTable?.id]
  );

  const latestTrackedOrder =
    tableLiveOrders.find((o) => o.id === placedOrderId) || tableLiveOrders[0] || null;

  const visibleItems = useMemo(() => {
    return menu.filter((item) => {
      if (item.deleted || !item.inStock) return false;
      if (vegOnly && !item.isVeg) return false;
      if (activeCategory !== 'All' && item.category !== activeCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [menu, vegOnly, activeCategory, searchQuery]);

  // Group items by category for clear section headers
  const groupedItems = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of visibleItems) {
      const list = map.get(item.category) || [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [visibleItems]);

  const cartEntries = useMemo(() => {
    return Object.entries(cart)
      .map(([id, qty]) => {
        const item = menu.find((m) => m.id === id);
        return item && qty > 0 ? { item, qty } : null;
      })
      .filter((x): x is { item: MenuItem; qty: number } => x !== null);
  }, [cart, menu]);

  const totalItems = cartEntries.reduce((s, e) => s + e.qty, 0);
  const totalAmount = cartEntries.reduce((s, e) => s + e.item.price * e.qty, 0);

  const updateQty = (itemId: string, delta: number) => {
    setCart((prev) => {
      const next = (prev[itemId] || 0) + delta;
      const copy = { ...prev };
      if (next <= 0) delete copy[itemId];
      else copy[itemId] = next;
      return copy;
    });
  };

  const handleConfirmOrder = async () => {
    setPinError(null);
    if (geofenceActive && (locationStatus !== 'verified' || !customerCoords)) {
      if (locationStatus === 'too_far' && distanceMeters !== null) {
        setPinError(
          `You are ${formatDistanceLabel(distanceMeters)} away. Orders are only allowed within ${formatDistanceLabel(allowedRadiusMeters)} of ${settings.name}.`
        );
      } else {
        setPinError(
          'Location verification is required before booking. Please tap "Verify GPS" and allow location access.'
        );
      }
      return;
    }
    if (!customerName.trim()) {
      setPinError('Please enter your name so our waiter can serve your table.');
      return;
    }
    if (!pinInput.trim()) {
      setPinError('Please enter the 3-digit Table PIN from your waiter.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await onPlaceOrder({
        tableId: currentTable.id,
        orderType: 'dine_in',
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        cookingInstructions: cookingNotes.trim(),
        pin: pinInput.trim(),
        customerLat: customerCoords?.lat,
        customerLng: customerCoords?.lng,
        items: cartEntries.map((e) => ({ menuItemId: e.item.id, qty: e.qty })),
      });
      setPlacedOrderId(created.id);
      setCart({});
      setCookingNotes('');
      setSheetStep('closed');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Unable to place order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col">
      {/* Compact Preview Helper Bar (only when browsing inside POS switcher, hidden when scanned on phone) */}
      {!standaloneMode && (
        <div className="bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sticky top-0 z-30">
          <div className="flex items-center gap-3">
            {onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white font-medium cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to POS
              </button>
            )}
            <span className="text-slate-500">·</span>
            <span className="text-slate-200 font-medium">Digital QR Menu Preview</span>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-slate-300">
              <span>Table:</span>
              <select
                value={currentTable?.id}
                onChange={(e) => onSelectTable(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-white rounded-md px-2 py-1 text-xs focus:outline-none"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.pin ? `(PIN ${t.pin})` : '(Closed)'}
                  </option>
                ))}
              </select>
            </label>
            {currentTable?.pin && (
              <span className="font-mono-num text-amber-300 font-semibold">
                Waiter PIN: {currentTable.pin}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Responsive Container: Mobile-first full-bleed on phones, balanced 2-column menu grid on large screens */}
      <div className="w-full max-w-4xl mx-auto flex-1 pb-24 bg-white sm:my-4 sm:rounded-2xl sm:border sm:border-slate-200 sm:overflow-hidden shadow-xs">
        {/* Restaurant Hero Banner */}
        <div className="relative h-44 sm:h-52 w-full bg-slate-900 overflow-hidden">
          <img
            src={settings.heroImage}
            alt={settings.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />
          <div className="absolute inset-x-0 bottom-0 p-5 text-white flex items-end justify-between gap-4">
            <div>
              <div className="text-xs text-orange-300 font-semibold tracking-wide">
                {currentTable?.name} · Dine-In QR Menu
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
                {settings.name}
              </h1>
              <p className="text-xs text-slate-200/90 mt-1">{settings.address}</p>
            </div>
            {currentTable?.status !== 'available' ? (
              <div className="text-right shrink-0 text-xs text-emerald-300 font-medium">
                Table Active
              </div>
            ) : (
              <div className="text-right shrink-0 text-xs text-amber-300 font-medium">
                Ask waiter for PIN
              </div>
            )}
          </div>
        </div>

        {/* Locked Scanned Table Strip on Mobile (Table cannot be changed by guests; admin-only in POS) */}
        {standaloneMode && (
          <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Lock className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                {currentTable?.name}
              </span>
              <span className="text-[11px] text-slate-500">
                Locked to scanned QR · Ask admin to change table
              </span>
            </div>
            {onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                Staff POS
              </button>
            )}
          </div>
        )}

        {/* Subscription Suspended / Expired Notice */}
        {subscriptionBlocked && subscriptionMessage && (
          <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-red-900 text-xs font-medium flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
            <span>{subscriptionMessage}</span>
          </div>
        )}

        {/* Nearby Location Security Banner (shown whenever Geofencing is enabled) */}
        {geofenceActive && (
          <div
            className={`mx-4 sm:mx-6 mt-4 px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
              locationStatus === 'verified'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : locationStatus === 'checking'
                  ? 'bg-slate-50 border-slate-200 text-slate-700'
                  : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {locationStatus === 'verified' ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : locationStatus === 'checking' ? (
                <Crosshair className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <div className="min-w-0">
                {locationStatus === 'checking' && (
                  <span>Checking your distance from {settings.name}…</span>
                )}
                {locationStatus === 'verified' && distanceMeters !== null && (
                  <span>
                    <strong className="font-semibold">Nearby location verified</strong> ·{' '}
                    <span className="font-mono-num">{formatDistanceLabel(distanceMeters)}</span> from{' '}
                    {settings.name}
                  </span>
                )}
                {locationStatus === 'too_far' && distanceMeters !== null && (
                  <span>
                    <strong className="font-semibold">Outside booking zone</strong> · You are{' '}
                    <span className="font-mono-num">{formatDistanceLabel(distanceMeters)}</span> away
                    (must be within{' '}
                    <span className="font-mono-num">{formatDistanceLabel(allowedRadiusMeters)}</span>)
                  </span>
                )}
                {locationStatus === 'denied' && (
                  <span>
                    <strong className="font-semibold">Location permission required</strong> · Allow GPS access so we can confirm you are at {settings.name}.
                  </span>
                )}
                {(locationStatus === 'unavailable' || locationStatus === 'idle') && (
                  <span>
                    <strong className="font-semibold">GPS check required</strong> · Verify your location is within{' '}
                    <span className="font-mono-num">{formatDistanceLabel(allowedRadiusMeters)}</span> of{' '}
                    {settings.name} to order.
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={verifyLocation}
              disabled={locationStatus === 'checking'}
              className={`h-8 px-3 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                locationStatus === 'verified'
                  ? 'bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100/60'
                  : 'bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50'
              }`}
            >
              <MapPin className="w-3 h-3" />
              {locationStatus === 'checking'
                ? 'Checking…'
                : locationStatus === 'verified'
                  ? 'Recheck GPS'
                  : 'Verify GPS'}
            </button>
          </div>
        )}

        {/* Automatic Incoming Messages from Restaurant (fires live when marked Preparing / Ready / Completed) */}
        {tableNotifications.length > 0 && (
          <div className="mx-4 sm:mx-6 mt-4 space-y-2.5">
            {tableNotifications.slice(0, 3).map((notif) => {
              const isCompleted = notif.status === 'served' || notif.status === 'billed';
              const isReady = notif.status === 'ready';
              return (
                <div
                  key={notif.id}
                  role="status"
                  className={`px-4 py-3.5 rounded-2xl shadow-sm border flex items-start justify-between gap-3 ${
                    isCompleted
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : isReady
                        ? 'bg-amber-500 text-white border-amber-600'
                        : 'bg-blue-600 text-white border-blue-700'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0 mt-0.5">
                      {isCompleted ? (
                        <CheckCircle2 className="w-4 h-4 text-white" />
                      ) : (
                        <Bell className="w-4 h-4 text-white" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold leading-tight">{notif.title}</span>
                        <span className="text-[11px] text-white/80 font-mono-num">
                          {new Date(notif.createdAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-xs text-white/95 mt-1 leading-relaxed">{notif.message}</p>
                    </div>
                  </div>
                  {onDismissNotification && (
                    <button
                      type="button"
                      onClick={() => onDismissNotification(notif.id)}
                      aria-label="Dismiss message"
                      className="p-1 text-white/80 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Live Order Status Tracker Card */}
        {latestTrackedOrder && (
          <div className="mx-4 sm:mx-6 mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {latestTrackedOrder.status === 'new' ? (
                  <Clock className="w-5 h-5 text-blue-600 shrink-0" />
                ) : latestTrackedOrder.status === 'preparing' ? (
                  <ChefHat className="w-5 h-5 text-amber-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900">
                    {latestTrackedOrder.status === 'new' && 'Order placed — waiting for kitchen confirmation'}
                    {latestTrackedOrder.status === 'preparing' && 'Chef is preparing your order now'}
                    {latestTrackedOrder.status === 'ready' && 'Your food is ready and coming to your table'}
                    {latestTrackedOrder.status === 'served' && 'Order completed & served — enjoy your meal!'}
                  </div>
                  <div className="text-xs text-slate-600 truncate mt-0.5">
                    {latestTrackedOrder.orderNumber} · {latestTrackedOrder.items.reduce((s, i) => s + i.qty, 0)} items ·{' '}
                    <span className="font-mono-num font-semibold">
                      {settings.currencySymbol}
                      {latestTrackedOrder.subtotal}
                    </span>
                  </div>
                </div>
              </div>
              <a
                href={buildOrderWhatsAppHref(latestTrackedOrder)}
                target="_blank"
                rel="noreferrer"
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send on WhatsApp
              </a>
            </div>

            {/* 4-step visual status progress bar */}
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {(['new', 'preparing', 'ready', 'served'] as const).map((step, idx) => {
                const orderRank =
                  latestTrackedOrder.status === 'new'
                    ? 0
                    : latestTrackedOrder.status === 'preparing'
                      ? 1
                      : latestTrackedOrder.status === 'ready'
                        ? 2
                        : 3;
                const done = idx <= orderRank;
                const labels = ['Placed', 'Cooking', 'Ready', 'Completed'];
                return (
                  <div key={step} className="space-y-1">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        done ? 'bg-emerald-600' : 'bg-emerald-200/80'
                      }`}
                    />
                    <div
                      className={`text-[10px] font-semibold text-center ${
                        done ? 'text-emerald-800' : 'text-slate-400'
                      }`}
                    >
                      {labels[idx]}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick Table Message Bar (Sends live message directly to Owner/Manager dashboard) */}
        {onSendMessage && (
          <div className="mx-4 sm:mx-6 mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
                <Bell className="w-3 h-3 text-orange-600" />
                Quick Message Staff:
              </span>
              {['Call Waiter', 'Need Water', 'Request Bill'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleQuickServiceMsg(preset, 'service_request')}
                  className="h-7 px-2.5 rounded-lg bg-white border border-slate-200 hover:border-orange-400 hover:text-orange-700 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={quickMsgText}
                onChange={(e) => setQuickMsgText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && quickMsgText.trim()) {
                    handleQuickServiceMsg(quickMsgText, 'guest_message');
                  }
                }}
                placeholder="Type a message to the counter / waiter…"
                className="flex-1 h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs focus:outline-none focus:border-orange-500"
              />
              <button
                type="button"
                disabled={!quickMsgText.trim()}
                onClick={() => handleQuickServiceMsg(quickMsgText, 'guest_message')}
                className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </div>
            {msgSentBanner && (
              <div className="text-[11px] font-semibold text-emerald-700">{msgSentBanner}</div>
            )}
          </div>
        )}

        {/* Category Filter Tabs + Search + Veg Toggle */}
        <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-slate-100 space-y-3 bg-white">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {categories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`h-9 px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search across entire menu"
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer transition-colors ${
                vegOnly
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <VegMark isVeg={true} />
              Veg Only
            </button>
          </div>
        </div>

        {/* Menu Sections */}
        <div className="px-4 sm:px-6 py-5 space-y-7">
          {groupedItems.length === 0 ? (
            <div className="py-16 text-center">
              <UtensilsCrossed className="w-9 h-9 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700">No dishes match your filter</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setVegOnly(false);
                  setActiveCategory('All');
                }}
                className="mt-3 text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
              >
                Reset menu filters
              </button>
            </div>
          ) : (
            groupedItems.map(([categoryName, items]) => (
              <section key={categoryName} className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-slate-100 pb-2">
                  <h2 className="text-base font-bold text-slate-900">{categoryName}</h2>
                  <span className="text-xs text-slate-400 font-mono-num">{items.length} dishes</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {items.map((item) => {
                    const qty = cart[item.id] || 0;
                    return (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200/80 bg-white hover:border-slate-300 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <VegMark isVeg={item.isVeg} />
                            {item.isChefSpecial && (
                              <span className="text-[11px] font-semibold text-orange-600">
                                Chef&apos;s Special
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 leading-snug">{item.name}</h3>
                          <div className="font-mono-num text-sm font-bold text-slate-900">
                            {settings.currencySymbol}
                            {item.price}
                          </div>
                          <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                            {item.description}
                          </p>
                        </div>

                        <div className="flex flex-col items-center shrink-0 w-24">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-24 h-22 rounded-xl object-cover border border-slate-100"
                            />
                          ) : (
                            <div className="w-24 h-22 rounded-xl bg-slate-50 border border-slate-200/70 flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                              <UtensilsCrossed className="w-5 h-5 mb-1 text-slate-300" />
                              <span className="text-[10px] font-medium leading-tight text-slate-500 line-clamp-2">
                                {item.category}
                              </span>
                            </div>
                          )}

                          <div className="-mt-3.5 z-10 w-20">
                            {qty === 0 ? (
                              <button
                                type="button"
                                onClick={() => updateQty(item.id, 1)}
                                className="w-full h-9 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                              >
                                + Add
                              </button>
                            ) : (
                              <div className="w-full h-9 rounded-lg bg-white border border-orange-500 shadow-sm flex items-center justify-between overflow-hidden">
                                <button
                                  type="button"
                                  aria-label={`Decrease ${item.name}`}
                                  onClick={() => updateQty(item.id, -1)}
                                  className="w-7 h-full text-orange-600 font-bold hover:bg-orange-50 cursor-pointer"
                                >
                                  −
                                </button>
                                <span className="text-xs font-bold font-mono-num text-slate-900">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase ${item.name}`}
                                  onClick={() => updateQty(item.id, 1)}
                                  className="w-7 h-full text-orange-600 font-bold hover:bg-orange-50 cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>

      {/* Sticky Bottom Orange Cart Bar (Single CTA, compact height <= 15% mobile viewport) */}
      {totalItems > 0 && sheetStep === 'closed' && (
        <div className="fixed bottom-4 inset-x-0 z-30 px-4 pointer-events-none">
          <div className="max-w-xl mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setSheetStep('cart')}
              className="w-full h-14 px-5 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white shadow-xl shadow-orange-600/25 flex items-center justify-between transition-transform active:scale-[0.99] cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <div className="text-sm font-bold leading-tight">
                    {totalItems} {totalItems === 1 ? 'item' : 'items'} ·{' '}
                    <span className="font-mono-num">
                      {settings.currencySymbol}
                      {totalAmount}
                    </span>
                  </div>
                  <div className="text-[11px] text-orange-100">{currentTable?.name}</div>
                </div>
              </div>
              <span className="text-sm font-bold inline-flex items-center gap-1.5">
                Place Order
                <ArrowRight className="w-4 h-4" />
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Sheet: Step 1 (Cart Review) & Step 2 (Customer Info + Table Security PIN) */}
      {sheetStep !== 'closed' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {sheetStep === 'cart'
                    ? `Your Cart — ${currentTable?.name}`
                    : `Confirm Order — ${currentTable?.name}`}
                </h2>
                <p className="text-xs text-slate-500">
                  {totalItems} items · {settings.currencySymbol}
                  {totalAmount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSheetStep('closed');
                  setPinError(null);
                }}
                aria-label="Close cart sheet"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {sheetStep === 'cart' ? (
              <>
                <div className="p-6 overflow-y-auto space-y-3 flex-1">
                  {cartEntries.map(({ item, qty }) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 last:border-b-0"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <VegMark isVeg={item.isVeg} />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">{item.name}</div>
                          <div className="text-xs text-slate-500 font-mono-num">
                            {settings.currencySymbol}
                            {item.price} each
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="inline-flex items-center rounded-lg border border-slate-200 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, -1)}
                            className="w-8 h-8 text-slate-700 hover:bg-slate-100 font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <span className="w-7 text-center text-xs font-bold font-mono-num">{qty}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, 1)}
                            className="w-8 h-8 text-slate-700 hover:bg-slate-100 font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <span className="w-16 text-right font-mono-num text-sm font-bold text-slate-900">
                          {settings.currencySymbol}
                          {item.price * qty}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-base font-bold text-slate-900">
                    <span>Total</span>
                    <span className="font-mono-num">
                      {settings.currencySymbol}
                      {totalAmount}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSheetStep('checkout')}
                    className="w-full h-12 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    Place Order
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-6 overflow-y-auto space-y-4 flex-1">
                  {/* Compact Order Summary */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1 text-xs">
                    {cartEntries.map(({ item, qty }) => (
                      <div key={item.id} className="flex justify-between text-slate-700">
                        <span>
                          {item.name} × {qty}
                        </span>
                        <span className="font-mono-num font-medium">
                          {settings.currencySymbol}
                          {item.price * qty}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between font-bold text-slate-900 pt-1.5 mt-1.5 border-t border-slate-200 text-sm">
                      <span>Total</span>
                      <span className="font-mono-num">
                        {settings.currencySymbol}
                        {totalAmount}
                      </span>
                    </div>
                  </div>

                  {geofenceActive && (
                    <div
                      className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                        locationStatus === 'verified'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {locationStatus === 'verified' ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <MapPin className="w-4 h-4 text-amber-600 shrink-0" />
                        )}
                        <span className="truncate">
                          {locationStatus === 'verified' && distanceMeters !== null
                            ? `Verified nearby (${formatDistanceLabel(distanceMeters)} away)`
                            : locationStatus === 'too_far' && distanceMeters !== null
                              ? `Too far (${formatDistanceLabel(distanceMeters)} away · max ${formatDistanceLabel(allowedRadiusMeters)})`
                              : 'GPS verification needed to place order'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={verifyLocation}
                        className="text-[11px] font-bold underline cursor-pointer shrink-0"
                      >
                        {locationStatus === 'checking' ? 'Checking…' : 'Verify'}
                      </button>
                    </div>
                  )}

                  {pinError && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                      {pinError}
                    </div>
                  )}

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Your Name *
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Akash"
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="e.g. 9876543210"
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Cooking Instructions <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        type="text"
                        value={cookingNotes}
                        onChange={(e) => setCookingNotes(e.target.value)}
                        placeholder="e.g. less spicy, extra gravy"
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-orange-600" />
                          Table PIN *
                        </span>
                        {!standaloneMode && currentTable?.pin && (
                          <button
                            type="button"
                            onClick={() => setPinInput(currentTable.pin || '')}
                            className="text-[11px] text-orange-600 hover:underline font-medium cursor-pointer"
                          >
                            Fill active PIN ({currentTable.pin})
                          </button>
                        )}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 3))}
                        placeholder="Ask your waiter for 3-digit PIN"
                        className="w-full h-12 px-4 rounded-xl border-2 border-slate-300 focus:border-orange-500 text-center font-mono-num text-xl font-bold tracking-[0.4em] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setSheetStep('cart')}
                    className="h-11 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold cursor-pointer hover:bg-slate-100"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={
                      subscriptionBlocked ||
                      submitting ||
                      (geofenceActive && locationStatus !== 'verified')
                    }
                    onClick={handleConfirmOrder}
                    className="h-11 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                  >
                    {subscriptionBlocked
                      ? 'Ordering Paused'
                      : submitting
                        ? 'Verifying Order…'
                        : geofenceActive && locationStatus !== 'verified'
                          ? 'Verify GPS First'
                          : 'Confirm Order'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
