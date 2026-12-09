import { useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChefHat,
  Copy,
  Lock,
  Plus,
  QrCode,
  ReceiptText,
  RefreshCw,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { MenuItem, Order, OrderStatus, RestaurantSettings, TableEntity } from '../types';
import { ConfirmActionModal } from './ConfirmActionModal';
import { VegMark } from './VegMark';

interface TableOrdersDrawerProps {
  table: TableEntity;
  tables: TableEntity[];
  orders: Order[];
  menu: MenuItem[];
  settings: RestaurantSettings;
  canChangeTable: boolean;
  onClose: () => void;
  onRegeneratePin: (tableId: string) => Promise<unknown>;
  onAcknowledge: (tableId: string) => Promise<unknown>;
  onCloseSession: (tableId: string) => Promise<unknown>;
  onTransferTable: (sourceTableId: string, targetTableId: string) => Promise<TableEntity>;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus, cancelReason?: string) => Promise<unknown>;
  onWaiterAddOrder: (payload: {
    tableId: string;
    orderType: 'dine_in';
    customerName: string;
    customerPhone: string;
    cookingInstructions: string;
    bypassPin: boolean;
    items: { menuItemId: string; qty: number }[];
  }) => Promise<unknown>;
  onOpenBill: () => void;
  onOpenCustomerMenu: (tableId: string) => void;
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  new: 'New Order',
  preparing: 'Preparing',
  ready: 'Ready',
  served: 'Completed',
  cancelled: 'Cancelled',
};

export function TableOrdersDrawer({
  table,
  tables,
  orders,
  menu,
  settings,
  canChangeTable,
  onClose,
  onRegeneratePin,
  onAcknowledge,
  onCloseSession,
  onTransferTable,
  onUpdateOrderStatus,
  onWaiterAddOrder,
  onOpenBill,
  onOpenCustomerMenu,
}: TableOrdersDrawerProps) {
  const [copiedPin, setCopiedPin] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [targetTableId, setTargetTableId] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [searchDish, setSearchDish] = useState('');
  const [draftCart, setDraftCart] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [cancelTargetOrder, setCancelTargetOrder] = useState<Order | null>(null);

  const availableDestinationTables = tables.filter(
    (t) => t.id !== table.id && t.status === 'available'
  );
  const activeOrders = orders.filter((o) => !o.billed && o.status !== 'cancelled');
  const runningTotal =
    activeOrders.reduce((s, o) => s + o.subtotal, 0) + (table.baseCharge || 0);

  const handleCopyPin = async () => {
    if (!table.pin) return;
    try {
      await navigator.clipboard.writeText(table.pin);
    } catch {
      // Fallback
    }
    setCopiedPin(true);
    setTimeout(() => setCopiedPin(false), 1800);
  };

  const filteredMenu = menu.filter(
    (m) =>
      !m.deleted &&
      m.inStock &&
      (m.name.toLowerCase().includes(searchDish.toLowerCase()) ||
        m.category.toLowerCase().includes(searchDish.toLowerCase()))
  );

  const draftItemsCount = Object.values(draftCart).reduce((s, q) => s + q, 0);

  const handleWaiterSubmit = async () => {
    const items = Object.entries(draftCart)
      .filter(([, q]) => q > 0)
      .map(([menuItemId, qty]) => ({ menuItemId, qty }));
    if (items.length === 0) return;
    setSubmitting(true);
    try {
      await onWaiterAddOrder({
        tableId: table.id,
        orderType: 'dine_in',
        customerName: table.customerName || 'Walk-in Guest',
        customerPhone: table.customerPhone || '',
        cookingInstructions: 'Added by captain',
        bypassPin: true,
        items,
      });
      setDraftCart({});
      setShowQuickAdd(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/45 backdrop-blur-[1px]">
      <div className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold text-slate-900">{table.name}</h2>
              <span className="text-xs font-medium text-slate-500">
                {table.status === 'new_order'
                  ? 'New order received'
                  : table.status === 'occupied'
                    ? 'Active session'
                    : 'Available'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {table.customerName ? `Guest: ${table.customerName}` : `Seats ${table.capacity}`}
              {table.baseCharge > 0 ? ` · Room charge ${settings.currencySymbol}${table.baseCharge}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close table drawer"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Table Security PIN Strip */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Table Security PIN (Share with guest)</div>
                <div className="font-mono-num text-2xl font-bold tracking-widest text-slate-900">
                  {table.pin || '---'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyPin}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedPin ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedPin ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => onRegeneratePin(table.id)}
                title="Generate new 3-digit PIN"
                className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenCustomerMenu(table.id)}
              className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              Open Guest QR Menu
            </button>
            <button
              type="button"
              onClick={() => setShowQuickAdd((v) => !v)}
              className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {showQuickAdd ? 'Back to Orders' : 'Add Items (Waiter)'}
            </button>
            {canChangeTable && (table.status !== 'available' || activeOrders.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setShowTransfer((v) => !v);
                  if (!targetTableId && availableDestinationTables[0]) {
                    setTargetTableId(availableDestinationTables[0].id);
                  }
                }}
                className="h-8 px-3 rounded-lg border border-orange-300 bg-orange-50 text-orange-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-orange-100 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Change Table
              </button>
            )}
            {table.status === 'new_order' && (
              <button
                type="button"
                onClick={() => onAcknowledge(table.id)}
                className="h-8 px-3 rounded-lg bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-blue-700 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Acknowledge Alert
              </button>
            )}
          </div>

          {showTransfer && canChangeTable && (
            <div className="mt-3 p-3 rounded-xl bg-white border border-orange-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Admin: Shift {table.name} to Another Table
                </span>
                <button
                  type="button"
                  onClick={() => setShowTransfer(false)}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Close
                </button>
              </div>
              {availableDestinationTables.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No empty tables are currently available to transfer this session.
                </p>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    value={targetTableId || availableDestinationTables[0].id}
                    onChange={(e) => setTargetTableId(e.target.value)}
                    className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900"
                  >
                    {availableDestinationTables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} (Seats {t.capacity})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={transferring}
                    onClick={async () => {
                      const dest = targetTableId || availableDestinationTables[0]?.id;
                      if (!dest) return;
                      setTransferring(true);
                      try {
                        await onTransferTable(table.id, dest);
                        setShowTransfer(false);
                      } finally {
                        setTransferring(false);
                      }
                    }}
                    className="h-9 px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {transferring ? 'Moving…' : 'Confirm Move'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Body: Either Waiter Quick-Add OR Live Orders List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {showQuickAdd ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Captain Quick Entry</h3>
                <span className="text-xs text-slate-500">Bypasses guest PIN</span>
              </div>
              <input
                type="text"
                value={searchDish}
                onChange={(e) => setSearchDish(e.target.value)}
                placeholder="Search dishes…"
                className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
              />
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {filteredMenu.map((item) => {
                  const qty = draftCart[item.id] || 0;
                  return (
                    <div key={item.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <VegMark isVeg={item.isVeg} />
                          <span className="text-sm font-medium text-slate-800 truncate">{item.name}</span>
                        </div>
                        <div className="text-xs text-slate-500 font-mono-num mt-0.5">
                          {settings.currencySymbol}
                          {item.price} · {item.category}
                        </div>
                      </div>
                      {qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => setDraftCart((c) => ({ ...c, [item.id]: 1 }))}
                          className="h-8 px-3 rounded-lg border border-orange-500 text-orange-600 text-xs font-semibold hover:bg-orange-50 cursor-pointer shrink-0"
                        >
                          + Add
                        </button>
                      ) : (
                        <div className="inline-flex items-center rounded-lg border border-orange-500 bg-orange-50 overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftCart((c) => {
                                const next = (c[item.id] || 0) - 1;
                                const copy = { ...c };
                                if (next <= 0) delete copy[item.id];
                                else copy[item.id] = next;
                                return copy;
                              })
                            }
                            className="w-8 h-8 text-orange-700 font-bold hover:bg-orange-100 cursor-pointer"
                          >
                            −
                          </button>
                          <span className="w-7 text-center text-xs font-bold font-mono-num text-orange-900">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDraftCart((c) => ({ ...c, [item.id]: (c[item.id] || 0) + 1 }))}
                            className="w-8 h-8 text-orange-700 font-bold hover:bg-orange-100 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {draftItemsCount > 0 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleWaiterSubmit}
                  className="w-full h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  {submitting ? 'Sending to Kitchen…' : `Send KOT (${draftItemsCount} items)`}
                </button>
              )}
            </div>
          ) : activeOrders.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-2xl px-6">
              <QrCode className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">Waiting for Guest Orders</h3>
              <p className="text-xs text-slate-500 mt-1.5 max-w-xs mx-auto leading-relaxed">
                Share PIN <span className="font-mono-num font-bold text-slate-900">{table.pin}</span> with the
                table, or click &ldquo;Open Guest QR Menu&rdquo; above to place a live test order.
              </p>
            </div>
          ) : (
            activeOrders.map((order) => (
              <div
                key={order.id}
                className={`rounded-xl border p-4 space-y-3 ${
                  order.status === 'new'
                    ? 'border-blue-300 bg-blue-50/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <span className="font-mono-num font-bold text-slate-900">{order.orderNumber}</span>
                    <span>·</span>
                    <span>{order.customerName}</span>
                    <span>·</span>
                    <span>
                      {new Date(order.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      order.status === 'new'
                        ? 'text-blue-700'
                        : order.status === 'preparing'
                          ? 'text-amber-700'
                          : order.status === 'ready'
                            ? 'text-emerald-700'
                            : 'text-slate-600'
                    }`}
                  >
                    {STATUS_LABEL[order.status]}
                  </span>
                </div>

                <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
                  {order.items.map((item) => (
                    <div key={item.menuItemId} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <VegMark isVeg={item.isVeg} />
                        <span className="text-slate-800 truncate">{item.name}</span>
                        <span className="font-mono-num text-xs text-slate-500">×{item.qty}</span>
                      </div>
                      <span className="font-mono-num font-medium text-slate-900">
                        {settings.currencySymbol}
                        {item.price * item.qty}
                      </span>
                    </div>
                  ))}
                </div>

                {order.cookingInstructions && (
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200/70 rounded-lg px-3 py-2">
                    Note: {order.cookingInstructions}
                  </div>
                )}

                {/* Status Progression Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {order.status === 'new' && (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderStatus(order.id, 'preparing')}
                      className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ChefHat className="w-3.5 h-3.5" />
                      Accept & Prepare
                    </button>
                  )}
                  {order.status === 'preparing' && (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderStatus(order.id, 'ready')}
                      className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Mark Ready
                    </button>
                  )}
                  {order.status !== 'served' && (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderStatus(order.id, 'served')}
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Mark as Completed
                    </button>
                  )}
                  {order.status !== 'served' && (
                    <button
                      type="button"
                      onClick={() => setCancelTargetOrder(order)}
                      className="h-8 px-2.5 rounded-lg text-xs text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer ml-auto"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Summary + Bill CTA */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Running Table Subtotal</span>
            <span className="font-mono-num text-xl font-bold text-slate-900">
              {settings.currencySymbol}
              {runningTotal}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-600 hover:text-red-600 hover:border-red-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Release Table
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await onCloseSession(table.id);
                  onClose();
                }}
                className="h-11 px-3.5 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Release?
              </button>
            )}
            <button
              type="button"
              disabled={runningTotal === 0}
              onClick={onOpenBill}
              className="flex-1 h-11 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <ReceiptText className="w-4 h-4" />
              Show Bill & UPI QR
            </button>
          </div>
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(cancelTargetOrder)}
        title="Cancel Kitchen Order?"
        description="Cancelling a KOT records an audit entry so order totals stay accurate."
        detailBadge={
          cancelTargetOrder
            ? `${cancelTargetOrder.orderNumber} · ${cancelTargetOrder.tableName} · ${settings.currencySymbol}${cancelTargetOrder.subtotal}`
            : undefined
        }
        confirmLabel="Cancel Order"
        requireReason
        defaultReason="Guest requested cancellation"
        onCancel={() => setCancelTargetOrder(null)}
        onConfirm={async (reason) => {
          if (!cancelTargetOrder) return;
          await onUpdateOrderStatus(cancelTargetOrder.id, 'cancelled', reason);
          setCancelTargetOrder(null);
        }}
      />
    </div>
  );
}
