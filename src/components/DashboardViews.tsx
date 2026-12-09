import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Ban,
  Check,
  ChefHat,
  Clock,
  Copy,
  Crosshair,
  Download,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type {
  AppState,
  Bill,
  MenuItem,
  Offer,
  Order,
  OrderStatus,
  QrScanMode,
  RestaurantSettings,
  StaffMember,
  StaffRole,
} from '../types';
import {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  formatDistanceLabel,
  isValidLatitude,
  isValidLongitude,
  parseCoordsFromText,
} from '../utils/geo';
import { ConfirmActionModal } from './ConfirmActionModal';
import { QrCanvas } from './QrCanvas';
import { buildTableQrPayload } from './TableQrModal';
import { VegMark } from './VegMark';

/* ============================================================================
 * 1. MENU MANAGEMENT VIEW
 * ========================================================================== */
interface MenuManagementProps {
  state: AppState;
  onAdd: (payload: Omit<MenuItem, 'id' | 'inStock' | 'image'>) => Promise<unknown>;
  onUpdate: (id: string, payload: Partial<MenuItem>) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
}

export function MenuManagementView({ state, onAdd, onUpdate, onDelete }: MenuManagementProps) {
  const [filterCat, setFilterCat] = useState('All');
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Tandoor Se');
  const [price, setPrice] = useState('');
  const [isVeg, setIsVeg] = useState(true);
  const [isChefSpecial, setIsChefSpecial] = useState(false);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [pendingPriceChange, setPendingPriceChange] = useState<{
    item: MenuItem;
    nextPrice: number;
  } | null>(null);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<MenuItem | null>(null);

  // Full Dish Editor modal state (dish name, category, price, veg, special, stock, description)
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editVeg, setEditVeg] = useState(true);
  const [editChefSpecial, setEditChefSpecial] = useState(false);
  const [editInStock, setEditInStock] = useState(true);
  const [editDescription, setEditDescription] = useState('');
  const [savingDish, setSavingDish] = useState(false);

  const activeMenu = useMemo(() => state.menu.filter((m) => !m.deleted), [state.menu]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(activeMenu.map((m) => m.category)))],
    [activeMenu]
  );

  const filtered = activeMenu.filter((m) => filterCat === 'All' || m.category === filterCat);

  const openEditDishModal = (item: MenuItem) => {
    setEditingDish(item);
    setEditName(item.name);
    setEditCategory(item.category);
    setEditPrice(String(item.price));
    setEditVeg(item.isVeg);
    setEditChefSpecial(item.isChefSpecial);
    setEditInStock(item.inStock);
    setEditDescription(item.description || '');
  };

  const handleSaveDishEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDish || !editName.trim()) return;
    const parsedPrice = Math.round(Number(editPrice) || 0);
    if (parsedPrice <= 0) return;

    setSavingDish(true);
    try {
      await onUpdate(editingDish.id, {
        name: editName.trim(),
        category: editCategory.trim() || 'Main Course',
        price: parsedPrice,
        isVeg: editVeg,
        isChefSpecial: editChefSpecial,
        inStock: editInStock,
        description: editDescription.trim() || 'Freshly prepared to order.',
      });
      setEditingDish(null);
    } finally {
      setSavingDish(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !Number(price)) return;
    setSaving(true);
    try {
      await onAdd({
        name: name.trim(),
        category: category.trim() || 'Main Course',
        price: Number(price),
        isVeg,
        isChefSpecial,
        description: description.trim() || 'Freshly prepared to order.',
      });
      setName('');
      setPrice('');
      setDescription('');
      setIsChefSpecial(false);
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Menu Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeMenu.length} items · {activeMenu.filter((m) => m.inStock).length} available on Digital QR Menu
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {showAdd ? 'Close Form' : 'Add Dish'}
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Dish Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Malai Kofta"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
            <input
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Tandoor Se"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Price ({state.settings.currencySymbol}) *
            </label>
            <input
              required
              type="number"
              min="1"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="220"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>
          <div className="flex items-end gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 h-10 cursor-pointer">
              <input
                type="checkbox"
                checked={isVeg}
                onChange={(e) => setIsVeg(e.target.checked)}
                className="accent-emerald-600"
              />
              Veg
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 h-10 cursor-pointer">
              <input
                type="checkbox"
                checked={isChefSpecial}
                onChange={(e) => setIsChefSpecial(e.target.checked)}
                className="accent-orange-600"
              />
              Chef&apos;s Special
            </label>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Short Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Rich cashew cream gravy with soft paneer dumplings"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save to Menu'}
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilterCat(cat)}
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filterCat === cat
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Menu Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-3 px-4 font-semibold">Dish</th>
                <th className="text-left py-3 px-4 font-semibold">Category</th>
                <th className="text-right py-3 px-4 font-semibold">Price</th>
                <th className="text-center py-3 px-4 font-semibold">Chef&apos;s Special</th>
                <th className="text-center py-3 px-4 font-semibold">QR Menu Stock</th>
                <th className="text-right py-3 px-4 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <VegMark isVeg={item.isVeg} />
                      <div>
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500 line-clamp-1 max-w-md">{item.description}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">{item.category}</td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                    {editingPriceId === item.id ? (
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        <input
                          type="number"
                          min="1"
                          value={priceDraft}
                          onChange={(e) => setPriceDraft(e.target.value)}
                          className="w-20 h-8 px-2 rounded-lg border border-orange-400 text-right font-mono-num text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const nextVal = Math.round(Number(priceDraft) || 0);
                            if (nextVal <= 0) return;
                            if (nextVal === item.price) {
                              setEditingPriceId(null);
                              return;
                            }
                            setPendingPriceChange({ item, nextPrice: nextVal });
                          }}
                          className="h-8 px-2.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPriceId(null)}
                          className="h-8 px-2 rounded-lg border border-slate-200 text-[11px] text-slate-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        <span>
                          {state.settings.currencySymbol}
                          {item.price}
                        </span>
                        <button
                          type="button"
                          title={`Edit price for ${item.name}`}
                          onClick={() => {
                            setEditingPriceId(item.id);
                            setPriceDraft(String(item.price));
                          }}
                          className="p-1 rounded text-slate-400 hover:text-orange-600 hover:bg-orange-50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => onUpdate(item.id, { isChefSpecial: !item.isChefSpecial })}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-md cursor-pointer ${
                        item.isChefSpecial
                          ? 'bg-orange-50 text-orange-700'
                          : 'text-slate-400 hover:text-slate-700'
                      }`}
                    >
                      {item.isChefSpecial ? 'Featured' : 'Standard'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => onUpdate(item.id, { inStock: !item.inStock })}
                      className={`text-xs font-semibold px-3 py-1 rounded-md cursor-pointer ${
                        item.inStock
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {item.inStock ? 'In Stock' : 'Sold Out'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditDishModal(item)}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-orange-400 hover:text-orange-700 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteItem(item)}
                        aria-label={`Archive ${item.name}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Dish Modal (Name, Category, Price, Veg/Non-Veg, Special, Description) */}
      {editingDish && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                  <UtensilsCrossed className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Edit Menu Dish</h3>
                  <p className="text-xs text-slate-500">
                    Updates dish name and details on your POS &amp; live QR Menu immediately
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingDish(null)}
                aria-label="Close edit dish dialog"
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDishEdit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Dish Name *
                </label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Enter dish name"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category *
                </label>
                <input
                  required
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  placeholder="e.g. Main Course"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Price ({state.settings.currencySymbol}) *
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Short description shown on the guest QR menu"
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editVeg}
                    onChange={(e) => setEditVeg(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  Vegetarian
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editChefSpecial}
                    onChange={(e) => setEditChefSpecial(e.target.checked)}
                    className="accent-orange-600"
                  />
                  Chef&apos;s Special
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editInStock}
                    onChange={(e) => setEditInStock(e.target.checked)}
                    className="accent-slate-900"
                  />
                  In Stock on QR Menu
                </label>
              </div>

              {Number(editPrice) > 0 && Math.round(Number(editPrice)) !== editingDish.price && (
                <div className="sm:col-span-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900 font-mono-num">
                  Price change: {state.settings.currencySymbol}
                  {editingDish.price} → {state.settings.currencySymbol}
                  {Math.round(Number(editPrice))} (recorded in audit log)
                </div>
              )}

              <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDish(null)}
                  className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDish}
                  className="h-10 px-5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingDish ? 'Saving…' : 'Save Dish Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(pendingPriceChange)}
        danger={false}
        title="Confirm Menu Price Update"
        description="Changing a dish price immediately updates the live Digital QR Menu and records an audit entry."
        detailBadge={
          pendingPriceChange
            ? `${pendingPriceChange.item.name}: ${state.settings.currencySymbol}${pendingPriceChange.item.price} → ${state.settings.currencySymbol}${pendingPriceChange.nextPrice}`
            : undefined
        }
        confirmLabel="Update Price"
        onCancel={() => setPendingPriceChange(null)}
        onConfirm={async () => {
          if (!pendingPriceChange) return;
          await onUpdate(pendingPriceChange.item.id, { price: pendingPriceChange.nextPrice });
          setPendingPriceChange(null);
          setEditingPriceId(null);
        }}
      />

      <ConfirmActionModal
        open={Boolean(pendingDeleteItem)}
        title="Archive Menu Dish?"
        description="This hides the dish from active QR menus while keeping historical orders and bills intact in the audit log."
        detailBadge={
          pendingDeleteItem
            ? `${pendingDeleteItem.name} · ${state.settings.currencySymbol}${pendingDeleteItem.price}`
            : undefined
        }
        confirmLabel="Archive Dish"
        onCancel={() => setPendingDeleteItem(null)}
        onConfirm={async () => {
          if (!pendingDeleteItem) return;
          await onDelete(pendingDeleteItem.id);
          setPendingDeleteItem(null);
        }}
      />
    </div>
  );
}

/* ============================================================================
 * 2. LIVE KITCHEN OPERATIONS / KOT VIEW
 * ========================================================================== */
interface OperationsProps {
  state: AppState;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus, cancelReason?: string) => Promise<unknown>;
  onOpenTakeawayBill: (order: Order) => void;
}

export function OperationsView({ state, onUpdateOrderStatus, onOpenTakeawayBill }: OperationsProps) {
  const [statusFilter, setStatusFilter] = useState<'active' | 'all'>('active');
  const [cancelOrderTarget, setCancelOrderTarget] = useState<Order | null>(null);

  const orders = state.orders.filter((o) =>
    statusFilter === 'active' ? !o.billed && o.status !== 'cancelled' : true
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Kitchen Operations (Live KOT)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {state.orders.filter((o) => !o.billed && o.status === 'new').length} awaiting confirmation ·{' '}
            {state.orders.filter((o) => !o.billed && o.status === 'preparing').length} cooking now
          </p>
        </div>
        <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              statusFilter === 'active' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Active Tickets
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              statusFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            All History
          </button>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
          <ChefHat className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">Kitchen queue is clear</p>
          <p className="text-xs text-slate-500 mt-1">
            Orders placed from guest QR menus or counter takeaway appear here instantly.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {orders.map((order) => (
            <div
              key={order.id}
              className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                order.status === 'new' ? 'border-blue-400 ring-1 ring-blue-100' : 'border-slate-200'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{order.tableName}</span>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="font-mono-num text-xs text-slate-500">{order.orderNumber}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {order.customerName} ·{' '}
                      {new Date(order.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-bold uppercase tracking-wide ${
                      order.status === 'new'
                        ? 'text-blue-600'
                        : order.status === 'preparing'
                          ? 'text-amber-600'
                          : order.status === 'ready'
                            ? 'text-emerald-600'
                            : 'text-slate-500'
                    }`}
                  >
                    {order.status}
                  </span>
                </div>

                <div className="divide-y divide-slate-100 border-t border-b border-slate-100 py-2">
                  {order.items.map((item) => (
                    <div key={item.menuItemId} className="py-1.5 flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 text-slate-800">
                        <VegMark isVeg={item.isVeg} />
                        {item.name}
                      </span>
                      <span className="font-mono-num font-bold text-slate-900">×{item.qty}</span>
                    </div>
                  ))}
                </div>

                {order.cookingInstructions && (
                  <div className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2">
                    Note: {order.cookingInstructions}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono-num font-bold text-slate-900 text-sm">
                  {state.settings.currencySymbol}
                  {order.subtotal}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {order.status === 'new' && (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderStatus(order.id, 'preparing')}
                      className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Start Preparing
                    </button>
                  )}
                  {order.status === 'preparing' && (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderStatus(order.id, 'ready')}
                      className="h-9 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Mark Ready
                    </button>
                  )}
                  {order.status !== 'served' && order.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onUpdateOrderStatus(order.id, 'served')}
                      className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Mark Completed
                    </button>
                  )}
                  {order.status !== 'served' && order.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => setCancelOrderTarget(order)}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 hover:border-red-300 text-slate-500 hover:text-red-600 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  {order.orderType === 'takeaway' && !order.billed && order.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onOpenTakeawayBill(order)}
                      className="h-9 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Bill
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(cancelOrderTarget)}
        title="Cancel Kitchen Order?"
        description="Cancelling a KOT logs a reason in the hotel audit trail so kitchen & billing records stay aligned."
        detailBadge={
          cancelOrderTarget
            ? `${cancelOrderTarget.orderNumber} · ${cancelOrderTarget.tableName} · ${state.settings.currencySymbol}${cancelOrderTarget.subtotal}`
            : undefined
        }
        confirmLabel="Confirm Cancel Order"
        requireReason
        defaultReason="Kitchen item unavailable / Guest request"
        onCancel={() => setCancelOrderTarget(null)}
        onConfirm={async (reason) => {
          if (!cancelOrderTarget) return;
          await onUpdateOrderStatus(cancelOrderTarget.id, 'cancelled', reason);
          setCancelOrderTarget(null);
        }}
      />
    </div>
  );
}

/* ============================================================================
 * 3. ANALYTICS VIEW
 * ========================================================================== */
export function AnalyticsView({ state }: { state: AppState }) {
  const { bills, settings } = state;
  const activeBills = useMemo(() => bills.filter((b) => !b.voided), [bills]);
  const voidedCount = bills.length - activeBills.length;

  const totalRevenue = activeBills.reduce((s, b) => s + b.grandTotal, 0);
  const avgBill = activeBills.length > 0 ? Math.round(totalRevenue / activeBills.length) : 0;
  const upiRevenue = activeBills
    .filter((b) => b.paymentMethod === 'UPI')
    .reduce((s, b) => s + b.grandTotal, 0);
  const upiShare = totalRevenue > 0 ? Math.round((upiRevenue / totalRevenue) * 100) : 0;

  const paymentBreakdown = useMemo(() => {
    const map: Record<string, number> = { UPI: 0, Cash: 0, Card: 0, Swiggy: 0, Zomato: 0 };
    for (const b of activeBills) {
      map[b.paymentMethod] = (map[b.paymentMethod] || 0) + b.grandTotal;
    }
    return Object.entries(map).map(([method, amount]) => ({ method, amount }));
  }, [activeBills]);

  const topDishes = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const b of activeBills) {
      for (const item of b.items) {
        const cur = map.get(item.name) || { name: item.name, qty: 0, revenue: 0 };
        cur.qty += item.qty;
        cur.revenue += item.price * item.qty;
        map.set(item.name, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [activeBills]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Sales Analytics</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Live revenue metrics computed from {activeBills.length} settled bills
          {voidedCount > 0 ? ` (${voidedCount} voided excluded)` : ''}
        </p>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs text-slate-500 font-medium">Total Settled Sales</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1.5">
            {settings.currencySymbol}
            {totalRevenue.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {activeBills.length} bills closed{voidedCount > 0 ? ` · ${voidedCount} voided` : ''}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs text-slate-500 font-medium">Average Bill Value</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1.5">
            {settings.currencySymbol}
            {avgBill.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-slate-400 mt-1">Across dine-in & takeaway</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs text-slate-500 font-medium">UPI QR Payments</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1.5">{upiShare}%</div>
          <div className="text-xs text-slate-400 mt-1">
            {settings.currencySymbol}
            {upiRevenue.toLocaleString('en-IN')} collected via UPI
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <div className="text-xs text-slate-500 font-medium">Active Tables Right Now</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1.5">
            {state.tables.filter((t) => t.status !== 'available').length} / {state.tables.length}
          </div>
          <div className="text-xs text-slate-400 mt-1">Live floor occupancy</div>
        </div>
      </div>

      {/* Chart + Top Dishes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Revenue by Payment Channel</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentBreakdown} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="method" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => [`${settings.currencySymbol}${Number(value ?? 0)}`, 'Revenue']}
                  contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 12 }}
                />
                <Bar dataKey="amount" fill="#EA580C" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">Top Performing Dishes</h2>
          <div className="divide-y divide-slate-100">
            {topDishes.map((dish, idx) => (
              <div key={dish.name} className="py-2.5 flex items-center justify-between text-sm">
                <div className="min-w-0 pr-3">
                  <div className="font-medium text-slate-900 truncate">
                    {idx + 1}. {dish.name}
                  </div>
                  <div className="text-xs text-slate-500 font-mono-num">{dish.qty} portions sold</div>
                </div>
                <span className="font-mono-num font-bold text-slate-900 shrink-0">
                  {settings.currencySymbol}
                  {dish.revenue.toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. STAFF & ATTENDANCE VIEW (Full Profile, Monthly Salary & Total Present)
 * ========================================================================== */
interface StaffProps {
  state: AppState;
  mode: 'staff' | 'attendance';
  onAddStaff: (payload: {
    name: string;
    role: StaffRole;
    phone: string;
    shift: string;
    salary: number;
    joinedAt?: string;
    notes?: string;
  }) => Promise<unknown>;
  onUpdateStaff?: (
    id: string,
    payload: {
      name?: string;
      role?: StaffRole;
      phone?: string;
      shift?: string;
      salary?: number;
      presentDays?: number;
      joinedAt?: string;
      notes?: string;
    }
  ) => Promise<unknown>;
  onDeleteStaff?: (id: string) => Promise<unknown>;
  onToggleAttendance: (id: string) => Promise<unknown>;
}

function getStaffPresentMetrics(m: StaffMember): {
  totalPresent: number;
  thisMonthPresent: number;
  dates: string[];
} {
  const dates = Array.isArray(m.attendanceDates) ? m.attendanceDates : [];
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const monthDatesCount = dates.filter((d) => d.startsWith(monthPrefix)).length;
  const fallbackTotal = dates.length > 0 ? dates.length : m.checkedIn ? 1 : 0;
  const totalPresent =
    typeof m.presentDays === 'number' ? Math.max(m.presentDays, dates.length) : fallbackTotal;
  const thisMonthPresent = monthDatesCount > 0 ? monthDatesCount : Math.min(totalPresent, 30);
  return { totalPresent, thisMonthPresent, dates };
}

export function StaffAttendanceView({
  state,
  mode,
  onAddStaff,
  onUpdateStaff,
  onDeleteStaff,
  onToggleAttendance,
}: StaffProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('Waiter');
  const [phone, setPhone] = useState('');
  const [shift, setShift] = useState('Evening (16:00 - 23:30)');
  const [salary, setSalary] = useState('15000');
  const [joinedAt, setJoinedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  // Staff Detail & Edit Modal
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<StaffRole>('Waiter');
  const [editPhone, setEditPhone] = useState('');
  const [editShift, setEditShift] = useState('');
  const [editSalary, setEditSalary] = useState('');
  const [editPresentDays, setEditPresentDays] = useState('');
  const [editJoinedAt, setEditJoinedAt] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingStaff, setSavingStaff] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const presentCount = state.staff.filter((s) => s.checkedIn).length;
  const totalMonthlyPayroll = state.staff.reduce((sum, s) => sum + (s.salary || 0), 0);
  const totalAttendanceDays = state.staff.reduce(
    (sum, s) => sum + getStaffPresentMetrics(s).totalPresent,
    0
  );
  const currency = state.settings.currencySymbol || '₹';

  const openStaffDetails = (m: StaffMember) => {
    const metrics = getStaffPresentMetrics(m);
    setSelectedStaff(m);
    setEditName(m.name);
    setEditRole(m.role);
    setEditPhone(m.phone);
    setEditShift(m.shift);
    setEditSalary(String(m.salary ?? 0));
    setEditPresentDays(String(metrics.totalPresent));
    setEditJoinedAt(m.joinedAt || '');
    setEditNotes(m.notes || '');
    setConfirmRemove(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAddStaff({
      name: name.trim(),
      role,
      phone: phone.trim(),
      shift: shift.trim(),
      salary: Number(salary) || 0,
      joinedAt,
      notes: notes.trim(),
    });
    setName('');
    setPhone('');
    setSalary('15000');
    setNotes('');
    setShowAdd(false);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff || !onUpdateStaff) return;
    setSavingStaff(true);
    try {
      await onUpdateStaff(selectedStaff.id, {
        name: editName.trim(),
        role: editRole,
        phone: editPhone.trim(),
        shift: editShift.trim(),
        salary: Math.max(0, Math.round(Number(editSalary) || 0)),
        presentDays: Math.max(0, Math.round(Number(editPresentDays) || 0)),
        joinedAt: editJoinedAt,
        notes: editNotes.trim(),
      });
      setSelectedStaff(null);
    } finally {
      setSavingStaff(false);
    }
  };

  const handleExportStaffCsv = () => {
    const safeCell = (val: unknown) => {
      let s = String(val ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      'Staff ID',
      'Name',
      'Role',
      'Phone',
      'Shift',
      'Monthly Salary',
      'Total Present Days',
      'This Month Present',
      'Est. Earned (30d basis)',
      'Current Status',
      'Last Check-In',
      'Joined Date',
      'Notes',
    ];
    const rows = state.staff.map((m) => {
      const { totalPresent, thisMonthPresent } = getStaffPresentMetrics(m);
      const estPay = m.salary > 0 ? Math.round((m.salary / 30) * Math.min(30, thisMonthPresent)) : 0;
      return [
        m.id,
        m.name,
        m.role,
        m.phone,
        m.shift,
        m.salary,
        totalPresent,
        thisMonthPresent,
        estPay,
        m.checkedIn ? 'Checked In' : 'Off Shift',
        m.lastCheckIn || '',
        m.joinedAt || '',
        m.notes || '',
      ]
        .map(safeCell)
        .join(',');
    });
    const csv = `${header.map(safeCell).join(',')}\n${rows.join('\n')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${state.settings.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-staff-payroll-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {mode === 'staff' ? 'Staff Directory, Salary & Attendance' : 'Daily Attendance & Present Log'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {presentCount} of {state.staff.length} team members currently on shift · Click any member for full profile &amp; salary breakdown
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportStaffCsv}
            className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Staff Sheet (CSV)
          </button>
          {mode === 'staff' && (
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Staff
            </button>
          )}
        </div>
      </div>

      {/* Staff Summary KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Staff</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {state.staff.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active hotel team</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Present On Shift Now</div>
          <div className="font-mono-num text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {presentCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Checked in today</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Monthly Salary</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {currency}
            {totalMonthlyPayroll.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Combined monthly payroll</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Present Days Logged</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {totalAttendanceDays}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Across all staff members</div>
        </div>
      </div>

      {showAdd && mode === 'staff' && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Full Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Suresh Verma"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-orange-500"
            >
              <option value="Manager">Manager</option>
              <option value="Chef">Chef</option>
              <option value="Waiter">Waiter</option>
              <option value="Cashier">Cashier</option>
              <option value="Owner">Owner</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Phone Number</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Monthly Salary ({currency}) *
            </label>
            <input
              type="number"
              min={0}
              required
              value={salary}
              onChange={(e) => setSalary(e.target.value)}
              placeholder="15000"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Shift Timing</label>
            <input
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              placeholder="Evening (16:00 - 23:30)"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Joining Date</label>
            <input
              type="date"
              value={joinedAt}
              onChange={(e) => setJoinedAt(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional ID / remarks"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full h-10 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Save Staff Member
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-3 px-4 font-semibold">Team Member &amp; Contact</th>
                <th className="text-left py-3 px-4 font-semibold">Role &amp; Shift</th>
                <th className="text-left py-3 px-4 font-semibold">Today&apos;s Status</th>
                <th className="text-right py-3 px-4 font-semibold">Total Present</th>
                <th className="text-right py-3 px-4 font-semibold">Monthly Salary</th>
                <th className="text-right py-3 px-4 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.staff.map((m) => {
                const { totalPresent, thisMonthPresent } = getStaffPresentMetrics(m);
                const estEarned =
                  m.salary > 0
                    ? Math.round((m.salary / 30) * Math.min(30, thisMonthPresent))
                    : 0;
                return (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => openStaffDetails(m)}
                        className="text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-slate-900 group-hover:text-orange-600 transition-colors">
                          {m.name}
                        </div>
                        <div className="text-xs text-slate-500 font-mono-num">
                          {m.phone || 'No phone'} · ID: {m.id}
                        </div>
                        {m.joinedAt && (
                          <div className="text-[11px] text-slate-400 font-mono-num">
                            Joined {m.joinedAt}
                          </div>
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="font-semibold text-slate-800">{m.role}</div>
                      <div className="text-slate-500 mt-0.5">{m.shift}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <span
                        className={
                          m.checkedIn
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-500 font-medium'
                        }
                      >
                        {m.checkedIn ? 'Checked In' : 'Off Shift'}
                      </span>
                      {m.lastCheckIn && (
                        <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                          Last:{' '}
                          {new Date(m.lastCheckIn).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num tabular-nums">
                      <div className="font-bold text-slate-900 text-sm">
                        {totalPresent} {totalPresent === 1 ? 'day' : 'days'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {thisMonthPresent}d this month
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num tabular-nums">
                      <div className="font-bold text-slate-900 text-sm">
                        {m.salary > 0
                          ? `${currency}${m.salary.toLocaleString('en-IN')}`
                          : 'Owner'}
                      </div>
                      {m.salary > 0 && (
                        <div className="text-[11px] text-emerald-700 font-medium">
                          Est. earned: {currency}
                          {estEarned.toLocaleString('en-IN')}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleAttendance(m.id)}
                          className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            m.checkedIn
                              ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          {m.checkedIn ? (
                            <Clock className="w-3.5 h-3.5" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                          {m.checkedIn ? 'Check Out' : 'Check In'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openStaffDetails(m)}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-orange-400 hover:text-orange-700 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Details
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff Full Details & Edit Modal */}
      {selectedStaff && (() => {
        const metrics = getStaffPresentMetrics(selectedStaff);
        const numericSalary = Math.max(0, Number(editSalary) || 0);
        const numericPresent = Math.max(0, Number(editPresentDays) || 0);
        const estPay =
          numericSalary > 0
            ? Math.round((numericSalary / 30) * Math.min(30, numericPresent))
            : 0;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Staff Profile &amp; Salary — {selectedStaff.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono-num">
                    ID: {selectedStaff.id} ·{' '}
                    {selectedStaff.checkedIn ? 'Currently Checked In' : 'Currently Off Shift'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStaff(null)}
                  className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
                <div>
                  <div className="text-slate-500">Monthly Salary</div>
                  <div className="font-mono-num font-bold text-base text-slate-900 mt-0.5">
                    {currency}
                    {numericSalary.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Total Present</div>
                  <div className="font-mono-num font-bold text-base text-slate-900 mt-0.5">
                    {numericPresent} days
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Pro-Rata Est. (30d)</div>
                  <div className="font-mono-num font-bold text-base text-emerald-700 mt-0.5">
                    {currency}
                    {estPay.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {metrics.dates.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Recent Present Dates ({metrics.dates.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                    {metrics.dates.slice(0, 15).map((d) => (
                      <span
                        key={d}
                        className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-mono-num text-emerald-800"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleSaveEdit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    required
                    disabled={!onUpdateStaff}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                  <select
                    disabled={!onUpdateStaff}
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as StaffRole)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white disabled:bg-slate-50"
                  >
                    <option value="Owner">Owner</option>
                    <option value="Manager">Manager</option>
                    <option value="Chef">Chef</option>
                    <option value="Waiter">Waiter</option>
                    <option value="Cashier">Cashier</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    disabled={!onUpdateStaff}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Shift Timing
                  </label>
                  <input
                    disabled={!onUpdateStaff}
                    value={editShift}
                    onChange={(e) => setEditShift(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Monthly Salary ({currency}) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    disabled={!onUpdateStaff}
                    value={editSalary}
                    onChange={(e) => setEditSalary(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Total Present Days
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    disabled={!onUpdateStaff}
                    value={editPresentDays}
                    onChange={(e) => setEditPresentDays(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    disabled={!onUpdateStaff}
                    value={editJoinedAt}
                    onChange={(e) => setEditJoinedAt(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                  <input
                    disabled={!onUpdateStaff}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="ID / payment note"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm disabled:bg-slate-50"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2">
                  {onDeleteStaff && (
                    !confirmRemove ? (
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(true)}
                        className="h-9 px-3 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove Staff
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={savingStaff}
                        onClick={async () => {
                          setSavingStaff(true);
                          try {
                            await onDeleteStaff(selectedStaff.id);
                            setSelectedStaff(null);
                          } finally {
                            setSavingStaff(false);
                          }
                        }}
                        className="h-9 px-3 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Confirm Remove?
                      </button>
                    )
                  )}

                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setSelectedStaff(null)}
                      className="h-9 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    {onUpdateStaff && (
                      <button
                        type="submit"
                        disabled={savingStaff}
                        className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingStaff ? 'Saving…' : 'Save Details'}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

/* ============================================================================
 * 5. PAYMENT / BILL HISTORY VIEW (With Safe Void Audit Guard)
 * ========================================================================== */
export function PaymentsView({
  state,
  onInspectBill,
  onVoidBill,
}: {
  state: AppState;
  onInspectBill: (bill: Bill) => void;
  onVoidBill?: (billId: string, reason: string) => Promise<unknown>;
}) {
  const [methodFilter, setMethodFilter] = useState<string>('All');
  const [voidTarget, setVoidTarget] = useState<Bill | null>(null);
  const filtered = state.bills.filter(
    (b) => methodFilter === 'All' || b.paymentMethod === methodFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Payments & Settled Bills</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any bill to reprint thermal receipt or void with a logged audit reason
          </p>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {['All', 'UPI', 'Cash', 'Card', 'Swiggy', 'Zomato'].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethodFilter(m)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                methodFilter === m
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-3 px-4 font-semibold">Bill #</th>
                <th className="text-left py-3 px-4 font-semibold">Table / Guest</th>
                <th className="text-left py-3 px-4 font-semibold">Time</th>
                <th className="text-left py-3 px-4 font-semibold">Mode / Status</th>
                <th className="text-right py-3 px-4 font-semibold">Grand Total</th>
                <th className="text-right py-3 px-4 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((bill) => (
                <tr
                  key={bill.id}
                  className={bill.voided ? 'bg-red-50/40 text-slate-500' : 'hover:bg-slate-50/70'}
                >
                  <td className="py-3.5 px-4 font-mono-num font-bold text-slate-900">
                    <span className={bill.voided ? 'line-through text-slate-500' : ''}>
                      {bill.billNumber}
                    </span>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">{bill.tableName}</div>
                    <div className="text-xs text-slate-500">{bill.customerName}</div>
                    {bill.voided && bill.voidReason && (
                      <div className="text-[11px] text-red-700 font-medium mt-0.5">
                        Void reason: {bill.voidReason}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-500 font-mono-num">
                    {new Date(bill.settledAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="py-3.5 px-4 text-xs font-semibold">
                    {bill.voided ? (
                      <span className="text-red-700 font-bold">
                        VOIDED{bill.voidedBy ? ` · ${bill.voidedBy}` : ''}
                      </span>
                    ) : (
                      <span className="text-slate-700">
                        {bill.paymentMethod}
                        {bill.includeUpiQr ? ' · QR' : ''}
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono-num font-bold text-slate-900">
                    <span className={bill.voided ? 'line-through text-slate-400' : ''}>
                      {state.settings.currencySymbol}
                      {bill.grandTotal}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspectBill(bill)}
                        className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ReceiptText className="w-3.5 h-3.5" />
                        Receipt
                      </button>
                      {onVoidBill && !bill.voided && (
                        <button
                          type="button"
                          onClick={() => setVoidTarget(bill)}
                          className="h-8 px-2.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-xs font-semibold text-red-600 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Void
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(voidTarget)}
        title="Void Settled Bill?"
        description="Bills are never silently erased. Voiding marks this invoice as VOIDED, excludes it from revenue totals, and records who voided it and why."
        detailBadge={
          voidTarget
            ? `${voidTarget.billNumber} · ${voidTarget.tableName} · ${state.settings.currencySymbol}${voidTarget.grandTotal}`
            : undefined
        }
        confirmLabel="Void Bill"
        requireReason
        reasonLabel="Mandatory Void Reason *"
        reasonPlaceholder="e.g. Wrong payment mode entered / duplicate settlement"
        onCancel={() => setVoidTarget(null)}
        onConfirm={async (reason) => {
          if (!voidTarget || !onVoidBill || !reason) return;
          await onVoidBill(voidTarget.id, reason);
          setVoidTarget(null);
        }}
      />
    </div>
  );
}

/* ============================================================================
 * 6. OFFERS VIEW
 * ========================================================================== */
export function OffersView({
  state,
  onAddOffer,
  onToggleOffer,
}: {
  state: AppState;
  onAddOffer: (payload: Omit<Offer, 'id' | 'active'>) => Promise<unknown>;
  onToggleOffer: (id: string) => Promise<unknown>;
}) {
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'amount'>('percent');
  const [value, setValue] = useState('15');
  const [minOrder, setMinOrder] = useState('500');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !title.trim()) return;
    await onAddOffer({
      code,
      title,
      description: `Applies on bills above ${state.settings.currencySymbol}${minOrder}.`,
      discountType,
      value: Number(value) || 10,
      minOrder: Number(minOrder) || 0,
    });
    setCode('');
    setTitle('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Offers & Promotional Codes</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Active offers appear directly inside the Billing modal for one-click application
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
      >
        <input
          required
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Code (e.g. DINE20)"
          className="h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono-num uppercase focus:outline-none focus:border-orange-500"
        />
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Offer title *"
          className="lg:col-span-2 h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
        />
        <div className="flex gap-2">
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as 'percent' | 'amount')}
            className="h-10 px-2 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="percent">% Off</option>
            <option value="amount">{state.settings.currencySymbol} Off</option>
          </select>
          <input
            type="number"
            min="1"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono-num"
          />
        </div>
        <input
          type="number"
          min="0"
          value={minOrder}
          onChange={(e) => setMinOrder(e.target.value)}
          placeholder="Min order ₹"
          className="h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono-num"
        />
        <button
          type="submit"
          className="h-10 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
        >
          Create Offer
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {state.offers.map((offer) => (
          <div
            key={offer.id}
            className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-sm font-bold text-orange-600">{offer.code}</span>
                <span className={`text-xs font-semibold ${offer.active ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {offer.active ? 'Active' : 'Paused'}
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-1.5">{offer.title}</h3>
              <p className="text-xs text-slate-500 mt-1">{offer.description}</p>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <span className="text-xs font-mono-num text-slate-600">
                Min bill {state.settings.currencySymbol}
                {offer.minOrder}
              </span>
              <button
                type="button"
                onClick={() => onToggleOffer(offer.id)}
                className="text-xs font-semibold text-slate-700 hover:text-orange-600 cursor-pointer"
              >
                {offer.active ? 'Pause Offer' : 'Activate'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. CUSTOMERS DIRECTORY VIEW
 * ========================================================================== */
export function CustomersView({ state }: { state: AppState }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Guest Directory</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          {state.customers.length} returning guests captured automatically from QR orders & settled bills
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <th className="text-left py-3 px-4 font-semibold">Customer Name</th>
                <th className="text-left py-3 px-4 font-semibold">Phone</th>
                <th className="text-center py-3 px-4 font-semibold">Visits</th>
                <th className="text-right py-3 px-4 font-semibold">Total Spend</th>
                <th className="text-right py-3 px-4 font-semibold">Last Visit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.customers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold">
                      {c.name.charAt(0).toUpperCase()}
                    </div>
                    {c.name}
                  </td>
                  <td className="py-3.5 px-4 font-mono-num text-xs text-slate-600">{c.phone}</td>
                  <td className="py-3.5 px-4 text-center font-mono-num font-semibold text-slate-800">
                    {c.visits}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono-num font-bold text-slate-900">
                    {state.settings.currencySymbol}
                    {c.totalSpent.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-4 text-right text-xs text-slate-500 font-mono-num">
                    {new Date(c.lastVisit).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 8. DIGITAL QR STANDEE STUDIO VIEW (WhatsApp / SMS Auto-Message / Digital Menu)
 * ========================================================================== */
export function QrStandeesView({
  state,
  defaultBaseUrl,
  onOpenCustomerMenu,
  onStartTable,
  onUpdateSettings,
  onOpenMasterQr,
  onOpenAccountSettings,
}: {
  state: AppState;
  defaultBaseUrl: string;
  onOpenCustomerMenu: (tableId: string) => void;
  onStartTable: (tableId: string) => Promise<unknown>;
  onUpdateSettings: (payload: Partial<RestaurantSettings>) => Promise<unknown>;
  onOpenMasterQr: () => void;
  onOpenAccountSettings?: () => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState(state.settings.whatsappNumber || '919835100290');
  const [savedPhone, setSavedPhone] = useState(false);

  const activeMode: QrScanMode = state.settings.qrMode || 'menu';
  const resolvedBaseUrl = (state.settings.publicAppUrl || defaultBaseUrl).replace(/\/+$/, '');
  const hotelParam = state.settings.hotelId
    ? `&hotel=${encodeURIComponent(state.settings.hotelId)}`
    : '';
  const masterWebsiteUrl = `${resolvedBaseUrl}/?mode=menu${hotelParam}`;

  const handleModeChange = async (mode: QrScanMode) => {
    await onUpdateSettings({ qrMode: mode });
  };

  const handleSavePhone = async () => {
    const clean = phoneInput.replace(/\D/g, '');
    if (!clean) return;
    await onUpdateSettings({ whatsappNumber: clean });
    setSavedPhone(true);
    setTimeout(() => setSavedPhone(false), 1800);
  };

  const handleCopy = async (tableId: string, qrValue: string) => {
    try {
      await navigator.clipboard.writeText(qrValue);
    } catch {
      // Fallback
    }
    setCopiedId(tableId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDownloadTableQrPng = async (tableName: string, qrValue: string) => {
    try {
      const dataUrl = await QRCode.toDataURL(qrValue, {
        width: 800,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#111827', light: '#FFFFFF' },
      });
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${state.settings.name.toLowerCase().replace(/\s+/g, '-')}-${tableName
        .toLowerCase()
        .replace(/\s+/g, '-')}-qr.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      // Ignore transient canvas failure
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Table QR Standees</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Scan any table QR code on your mobile phone to automatically open WhatsApp / SMS message or the live Digital Menu
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Print Standees
        </button>
      </div>

      {/* Featured All-in-One Single Website QR Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
          <div className="p-2.5 rounded-xl border border-slate-200 bg-white shrink-0">
            <QrCanvas
              value={masterWebsiteUrl}
              size={128}
              darkColor="#111827"
              alt="All-in-One Website QR Code"
            />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-orange-600">All-in-One Website QR</div>
            <h2 className="text-lg font-bold text-slate-900">
              One QR Code for Your Entire Website
            </h2>
            <p className="text-xs text-slate-600 max-w-lg leading-relaxed">
              Scan this single QR code with any mobile phone camera to automatically open this website. Guests can select their table and place orders directly, or you can switch it to open the full dashboard.
            </p>
            <div className="text-[11px] font-mono-num text-slate-500 break-all">{masterWebsiteUrl}</div>
          </div>
        </div>
        <div className="flex flex-row sm:flex-col gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMasterQr}
            className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Download / Customize QR
          </button>
          <button
            type="button"
            onClick={() => handleCopy('master', masterWebsiteUrl)}
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copiedId === 'master' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedId === 'master' ? 'Link Copied' : 'Copy Website URL'}
          </button>
        </div>
      </div>

      {/* QR Scan Action Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-slate-600">Table QR Mode:</span>
          <div className="inline-flex p-1 bg-slate-100 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => handleModeChange('menu')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeMode === 'menu'
                  ? 'bg-white text-orange-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              Open Website Menu
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('whatsapp')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeMode === 'whatsapp'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp Auto-Message
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('sms')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeMode === 'sms'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              SMS Auto-Message
            </button>
          </div>
        </div>

        {activeMode !== 'menu' && (
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 whitespace-nowrap">Your Mobile #:</label>
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="919835100290"
              className="w-40 h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono-num focus:outline-none focus:border-orange-500"
            />
            <button
              type="button"
              onClick={handleSavePhone}
              className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {savedPhone ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
              {savedPhone ? 'Saved' : 'Update'}
            </button>
          </div>
        )}
      </div>

      {/* Nearby GPS Geofencing Security Status Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <ShieldCheck
            className={`w-4 h-4 shrink-0 ${
              state.settings.geofenceEnabled &&
              isValidLatitude(state.settings.restaurantLat) &&
              isValidLongitude(state.settings.restaurantLng)
                ? 'text-emerald-600'
                : 'text-slate-400'
            }`}
          />
          <div>
            <span className="font-semibold text-slate-900">Nearby QR Booking Security: </span>
            {state.settings.geofenceEnabled &&
            isValidLatitude(state.settings.restaurantLat) &&
            isValidLongitude(state.settings.restaurantLng) ? (
              <span className="text-emerald-700 font-medium">
                Active · Only guests within{' '}
                <span className="font-mono-num">
                  {formatDistanceLabel(
                    state.settings.geofenceRadiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS
                  )}
                </span>{' '}
                can book
              </span>
            ) : (
              <span className="text-slate-500">
                Off · Any QR scan with a valid PIN can book from anywhere
              </span>
            )}
          </div>
        </div>
        {onOpenAccountSettings && (
          <button
            type="button"
            onClick={onOpenAccountSettings}
            className="h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5 text-orange-600" />
            Configure Location Lock
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {state.tables.map((table) => {
          const liveSettings = {
            ...state.settings,
            whatsappNumber: phoneInput.replace(/\D/g, '') || state.settings.whatsappNumber,
            qrMode: activeMode,
          };
          const { qrValue } = buildTableQrPayload({
            mode: activeMode,
            settings: liveSettings,
            table,
            baseUrl: defaultBaseUrl,
          });
          return (
            <div
              key={table.id}
              className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col shadow-xs"
            >
              {/* Standee Header matching video */}
              <div className="bg-gradient-to-br from-orange-600 to-red-600 text-white px-5 py-4 text-center">
                <div className="font-display font-bold text-base tracking-tight">
                  {state.settings.name}
                </div>
                <div className="text-xs text-orange-100 mt-0.5 font-medium">{table.name}</div>
              </div>

              <div className="p-5 flex-1 flex flex-col items-center text-center">
                <p className="text-[11px] text-slate-500 mb-3">
                  {activeMode === 'whatsapp'
                    ? 'Scan to send WhatsApp message'
                    : activeMode === 'sms'
                      ? 'Scan to send SMS message'
                      : 'Scan to order from this table'}
                </p>
                <div className="p-2.5 rounded-xl border border-slate-200 bg-white">
                  <QrCanvas
                    value={qrValue}
                    size={156}
                    darkColor={
                      activeMode === 'whatsapp'
                        ? '#15803D'
                        : activeMode === 'sms'
                          ? '#1D4ED8'
                          : '#C2410C'
                    }
                    alt={`QR Code for ${table.name}`}
                  />
                </div>
                <div className="mt-3 text-xs text-slate-500">
                  {table.pin ? (
                    <span>
                      Active PIN:{' '}
                      <strong className="font-mono-num text-slate-900">{table.pin}</strong>
                    </span>
                  ) : (
                    <span>Ready to scan · Tap Unlock for PIN</span>
                  )}
                </div>
              </div>

              <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center gap-2">
                {!table.pin && (
                  <button
                    type="button"
                    onClick={() => onStartTable(table.id)}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    Unlock
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenCustomerMenu(table.id)}
                  className="flex-1 h-8 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Open Menu
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadTableQrPng(table.name, qrValue)}
                  title={`Download PNG QR for ${table.name}`}
                  className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(table.id, qrValue)}
                  title="Copy QR link"
                  className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                >
                  {copiedId === table.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 8B. LIVE MESSAGES & QR SCAN FEED VIEW
 * ========================================================================== */
export function MessagesView({
  state,
  onMarkAllRead,
  onOpenTable,
}: {
  state: AppState;
  onMarkAllRead: () => Promise<unknown>;
  onOpenTable: (tableId: string) => void;
}) {
  const unreadCount = state.messages.filter((m) => !m.read).length;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Live Table Messages</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Instant mobile QR scans, guest messages, waiter calls, and order alerts appear here automatically
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 text-emerald-600" />
            Mark all read ({unreadCount})
          </button>
        )}
      </div>

      {state.messages.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
          <MessageCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">No table messages yet</p>
          <p className="text-xs text-slate-500 mt-1">
            When guests scan a table QR code, call a waiter, or send an order, it arrives here instantly.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          {state.messages.map((msg) => (
            <div
              key={msg.id}
              className={`px-5 py-4 flex flex-wrap items-start justify-between gap-4 ${
                !msg.read ? 'bg-blue-50/40' : 'bg-white'
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-slate-900">{msg.tableName}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-medium text-slate-600">{msg.senderName}</span>
                  <span className="text-slate-300">·</span>
                  <span
                    className={`font-semibold ${
                      msg.type === 'order'
                        ? 'text-blue-700'
                        : msg.type === 'scan'
                          ? 'text-orange-600'
                          : 'text-emerald-700'
                    }`}
                  >
                    {msg.type === 'order'
                      ? 'Order'
                      : msg.type === 'scan'
                        ? 'QR Scanned'
                        : msg.type === 'service_request'
                          ? 'Waiter Call'
                          : 'Guest Message'}
                  </span>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed">{msg.text}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs text-slate-400 font-mono-num">
                  {new Date(msg.createdAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                {msg.tableId && (
                  <button
                    type="button"
                    onClick={() => onOpenTable(msg.tableId!)}
                    className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Open Table
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 9. ACCOUNT & RESTAURANT SETTINGS VIEW (Edit UPI ID & WhatsApp Receiver!)
 * ========================================================================== */
export function AccountSettingsView({
  state,
  onUpdateSettings,
  onResetDemo,
}: {
  state: AppState;
  onUpdateSettings: (payload: Partial<RestaurantSettings>) => Promise<unknown>;
  onResetDemo: () => Promise<unknown>;
}) {
  const [form, setForm] = useState<RestaurantSettings>(state.settings);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [coordPasteInput, setCoordPasteInput] = useState('');

  useEffect(() => {
    setForm(state.settings);
  }, [state.settings]);

  const handleCaptureCurrentLocation = () => {
    setSaveError(null);
    setGeoMessage(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setSaveError('GPS geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setForm((prev) => ({
          ...prev,
          restaurantLat: lat,
          restaurantLng: lng,
          geofenceEnabled: true,
          geofenceRadiusMeters:
            prev.geofenceRadiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS,
        }));
        setGeoMessage(
          `Captured GPS (${lat}, ${lng}). Click "Save Settings" to activate location lock.`
        );
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setSaveError(
            'Location permission was denied. Allow browser location access or paste your Google Maps link below.'
          );
        } else {
          setSaveError(
            'Could not determine GPS location right now. You can paste a Google Maps link or coordinates below.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleApplyPastedCoords = () => {
    setSaveError(null);
    const parsed = parseCoordsFromText(coordPasteInput);
    if (!parsed) {
      setSaveError(
        'Could not find coordinates in that text. Paste "23.6693, 86.1511" or a Google Maps link containing @lat,lng.'
      );
      return;
    }
    setForm((prev) => ({
      ...prev,
      restaurantLat: parsed.lat,
      restaurantLng: parsed.lng,
      geofenceEnabled: true,
      geofenceRadiusMeters:
        prev.geofenceRadiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS,
    }));
    setCoordPasteInput('');
    setGeoMessage(
      `Applied coordinates (${parsed.lat}, ${parsed.lng}). Click "Save Settings" to activate.`
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    if (
      form.geofenceEnabled &&
      (!isValidLatitude(form.restaurantLat) || !isValidLongitude(form.restaurantLng))
    ) {
      setSaveError(
        'Please capture or enter valid restaurant Latitude & Longitude before enabling Nearby Location Security.'
      );
      return;
    }
    try {
      await onUpdateSettings(form);
      setSaved(true);
      setGeoMessage(null);
      setTimeout(() => setSaved(false), 2200);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Restaurant Profile & Security Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure your restaurant identity, WhatsApp/SMS QR receiver phone, merchant UPI ID, and nearby QR location security
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Restaurant Name</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Display Phone Number</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              WhatsApp / SMS QR Receiver Number *
            </label>
            <input
              value={form.whatsappNumber || ''}
              onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
              placeholder="919835100290"
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Include country code (no spaces). Guests scanning Table QR message this number directly.
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Table QR Action</label>
            <select
              value={form.qrMode || 'whatsapp'}
              onChange={(e) => setForm({ ...form, qrMode: e.target.value as QrScanMode })}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-orange-500"
            >
              <option value="whatsapp">Open WhatsApp Auto-Message</option>
              <option value="sms">Open SMS Auto-Message</option>
              <option value="menu">Open Live Digital Menu</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Address (Printed on Receipt & Menu)</label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Merchant UPI ID (VPA) *
            </label>
            <input
              value={form.upiId}
              onChange={(e) => setForm({ ...form, upiId: e.target.value })}
              placeholder="merchant@okaxis"
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Used to generate dynamic exact-amount UPI QR codes on receipts.
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">UPI Payee Name</label>
            <input
              value={form.upiName}
              onChange={(e) => setForm({ ...form, upiName: e.target.value })}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN (Optional)</label>
            <input
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default GST Rate (%)</label>
            <input
              type="number"
              min="0"
              max="28"
              value={form.gstRate}
              onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) || 0 })}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {/* Nearby QR Booking Security (GPS Geofence) */}
        <div className="pt-5 border-t border-slate-200 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-orange-600" />
                <span>Nearby QR Booking Security (GPS Geofence)</span>
              </div>
              <p className="text-xs text-slate-500">
                When enabled, guests scanning a QR code can only place an order or booking if their phone GPS is within the allowed distance of your restaurant.
              </p>
            </div>

            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(form.geofenceEnabled)}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    geofenceEnabled: e.target.checked,
                  }))
                }
                className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              <span className="text-xs font-semibold text-slate-800">
                {form.geofenceEnabled ? 'Location Lock Enabled' : 'Enable Location Lock'}
              </span>
            </label>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={locating}
                onClick={handleCaptureCurrentLocation}
                className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
                {locating ? 'Detecting GPS…' : 'Use My Current GPS Location'}
              </button>

              <div className="flex-1 min-w-[220px] flex items-center gap-2">
                <input
                  type="text"
                  value={coordPasteInput}
                  onChange={(e) => setCoordPasteInput(e.target.value)}
                  placeholder="Or paste Google Maps link / 23.6693, 86.1511"
                  className="flex-1 h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs focus:outline-none focus:border-orange-500"
                />
                <button
                  type="button"
                  onClick={handleApplyPastedCoords}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Restaurant Latitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={form.restaurantLat ?? ''}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    setForm((prev) => ({
                      ...prev,
                      restaurantLat: val === '' ? null : Number(val),
                    }));
                  }}
                  placeholder="e.g. 23.669300"
                  className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Restaurant Longitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={form.restaurantLng ?? ''}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    setForm((prev) => ({
                      ...prev,
                      restaurantLng: val === '' ? null : Number(val),
                    }));
                  }}
                  placeholder="e.g. 86.151100"
                  className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Allowed Booking Distance
                </label>
                <select
                  value={form.geofenceRadiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      geofenceRadiusMeters: Number(e.target.value) || DEFAULT_GEOFENCE_RADIUS_METERS,
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 text-sm focus:outline-none focus:border-orange-500"
                >
                  <option value={50}>Within 50 meters (Strict indoor)</option>
                  <option value={100}>Within 100 meters</option>
                  <option value={150}>Within 150 meters (Recommended)</option>
                  <option value={250}>Within 250 meters</option>
                  <option value={500}>Within 500 meters</option>
                  <option value={1000}>Within 1 km</option>
                </select>
              </div>
            </div>

            {geoMessage && (
              <div className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {geoMessage}
              </div>
            )}

            {saveError && (
              <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {saveError}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <button
            type="button"
            disabled={resetting}
            onClick={async () => {
              setResetting(true);
              try {
                const fresh = (await onResetDemo()) as AppState;
                setForm(fresh.settings);
              } finally {
                setResetting(false);
              }
            }}
            className="h-10 px-4 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resetting ? 'Resetting…' : 'Reset Demo Restaurant Data'}
          </button>

          <button
            type="submit"
            className="h-10 px-5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saved ? 'Settings Saved' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

// Keep unused icon imports clean if needed
export const _iconRefs = { QrCode, Users };
