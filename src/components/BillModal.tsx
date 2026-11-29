import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  MessageCircle,
  Printer,
  QrCode,
  ReceiptText,
  X,
} from 'lucide-react';
import type {
  Bill,
  Offer,
  Order,
  OrderItem,
  PaymentMethod,
  RestaurantSettings,
  TableEntity,
} from '../types';
import { QrCanvas, buildUpiUri } from './QrCanvas';

interface BillModalProps {
  settings: RestaurantSettings;
  table: TableEntity | null;
  orders: Order[];
  offers: Offer[];
  existingBill?: Bill | null;
  onClose: () => void;
  onSettle?: (payload: {
    tableId: string | null;
    orderIds?: string[];
    paymentMethod: PaymentMethod;
    discountType: 'amount' | 'percent';
    discountValue: number;
    extraChargeLabel: string;
    extraChargeAmount: number;
    includeUpiQr: boolean;
    applyGst: boolean;
  }) => Promise<Bill>;
}

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card', 'Swiggy', 'Zomato'];

export function BillModal({
  settings,
  table,
  orders,
  offers,
  existingBill = null,
  onClose,
  onSettle,
}: BillModalProps) {
  const [settledBill, setSettledBill] = useState<Bill | null>(existingBill);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(existingBill?.paymentMethod || 'UPI');
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>(existingBill?.discountType || 'amount');
  const [discountInput, setDiscountInput] = useState<string>(
    existingBill && existingBill.discountValue > 0 ? String(existingBill.discountValue) : ''
  );
  const [appliedDiscount, setAppliedDiscount] = useState<{ type: 'amount' | 'percent'; value: number }>({
    type: existingBill?.discountType || 'amount',
    value: existingBill?.discountValue || 0,
  });
  const [extraLabel, setExtraLabel] = useState<string>(existingBill?.extraChargeLabel || '');
  const [extraAmountInput, setExtraAmountInput] = useState<string>(
    existingBill && existingBill.extraChargeAmount > 0 ? String(existingBill.extraChargeAmount) : ''
  );
  const [applyGst, setApplyGst] = useState<boolean>(
    existingBill ? existingBill.taxAmount > 0 : settings.gstRate > 0
  );
  const [includeUpiQr, setIncludeUpiQr] = useState<boolean>(
    existingBill ? existingBill.includeUpiQr : true
  );
  const [submitting, setSubmitting] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Aggregate items from active orders (or read from settled bill)
  const aggregatedItems: OrderItem[] = useMemo(() => {
    if (settledBill) return settledBill.items;
    const map = new Map<string, OrderItem>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      for (const item of o.items) {
        const cur = map.get(item.menuItemId);
        if (cur) cur.qty += item.qty;
        else map.set(item.menuItemId, { ...item });
      }
    }
    if (table && table.baseCharge > 0) {
      map.set(`room-${table.id}`, {
        menuItemId: `room-${table.id}`,
        name: `${table.name} Reservation`,
        price: table.baseCharge,
        qty: 1,
        isVeg: true,
      });
    }
    return Array.from(map.values());
  }, [orders, settledBill, table]);

  const subtotal = useMemo(
    () => (settledBill ? settledBill.subtotal : aggregatedItems.reduce((s, i) => s + i.price * i.qty, 0)),
    [aggregatedItems, settledBill]
  );

  const discountAmount = useMemo(() => {
    if (settledBill) return settledBill.discountAmount;
    const v = Math.max(0, appliedDiscount.value);
    if (appliedDiscount.type === 'percent') {
      return Math.min(subtotal, Math.round((subtotal * Math.min(100, v)) / 100));
    }
    return Math.min(subtotal, Math.round(v));
  }, [appliedDiscount, settledBill, subtotal]);

  const extraAmount = settledBill
    ? settledBill.extraChargeAmount
    : Math.max(0, Math.round(Number(extraAmountInput) || 0));

  const gstRate = settings.gstRate > 0 ? settings.gstRate : 5;
  const taxable = Math.max(0, subtotal - discountAmount + extraAmount);
  const taxAmount = settledBill
    ? settledBill.taxAmount
    : applyGst
      ? Math.round((taxable * gstRate) / 100)
      : 0;
  const grandTotal = settledBill ? settledBill.grandTotal : taxable + taxAmount;

  const displayBillNumber = settledBill?.billNumber || 'PREVIEW';
  const displayTableName = settledBill?.tableName || table?.name || orders[0]?.tableName || 'Counter';
  const displayCustomer =
    settledBill?.customerName || table?.customerName || orders[0]?.customerName || 'Walk-in Guest';
  const displayDate = new Date(settledBill?.settledAt || Date.now()).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const upiUri = buildUpiUri({
    upiId: settings.upiId,
    payeeName: settings.upiName || settings.name,
    amount: grandTotal,
    billNumber: displayBillNumber,
  });

  const handleApplyDiscount = () => {
    const val = Math.max(0, Number(discountInput) || 0);
    setAppliedDiscount({ type: discountType, value: val });
  };

  const handleApplyOffer = (offer: Offer) => {
    setDiscountType(offer.discountType);
    setDiscountInput(String(offer.value));
    setAppliedDiscount({ type: offer.discountType, value: offer.value });
  };

  const handleSettleAndPrint = async () => {
    if (!onSettle || settledBill) {
      window.print();
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await onSettle({
        tableId: table ? table.id : null,
        orderIds: orders.map((o) => o.id),
        paymentMethod,
        discountType: appliedDiscount.type,
        discountValue: appliedDiscount.value,
        extraChargeLabel: extraLabel || (extraAmount > 0 ? 'Extra Charge' : ''),
        extraChargeAmount: extraAmount,
        includeUpiQr,
        applyGst,
      });
      setSettledBill(created);
      setTimeout(() => {
        window.print();
      }, 260);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to settle bill');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWhatsAppShare = async () => {
    const lines = [
      `*${settings.name}*`,
      `${settings.address}`,
      `Bill: ${displayBillNumber} | ${displayTableName}`,
      `Guest: ${displayCustomer}`,
      `------------------------`,
      ...aggregatedItems.map(
        (i) => `${i.name} x${i.qty} = ${settings.currencySymbol}${i.price * i.qty}`
      ),
      `------------------------`,
      discountAmount > 0 ? `Discount: -${settings.currencySymbol}${discountAmount}` : null,
      taxAmount > 0 ? `GST: ${settings.currencySymbol}${taxAmount}` : null,
      `*Grand Total: ${settings.currencySymbol}${grandTotal}*`,
      includeUpiQr ? `Pay via UPI: ${settings.upiId}` : null,
      `Thank you for dining with us!`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopiedWhatsApp(true);
      setTimeout(() => setCopiedWhatsApp(false), 2400);
    } catch {
      setCopiedWhatsApp(true);
      setTimeout(() => setCopiedWhatsApp(false), 2400);
    }
  };

  const activeOffers = offers.filter((o) => o.active && subtotal >= o.minOrder);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-5xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center">
              <ReceiptText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {settledBill ? `Settled Receipt · ${settledBill.billNumber}` : `Bill · ${displayTableName}`}
              </h2>
              <p className="text-xs text-slate-500">
                {displayCustomer} · {aggregatedItems.reduce((s, i) => s + i.qty, 0)} items · {displayDate}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close bill modal"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Two-column body: Controls on Left + Live 80mm Thermal Receipt Preview on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 overflow-y-auto flex-1">
          {/* Left: Billing Controls */}
          <div className="lg:col-span-7 p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-slate-200">
            {settledBill && (
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
                <span className="font-medium flex items-center gap-2">
                  <Check className="w-4 h-4" />
                  Session settled via {settledBill.paymentMethod}. Thermal receipt ready.
                </span>
                <span className="font-mono-num text-xs font-semibold">{settledBill.billNumber}</span>
              </div>
            )}

            {errorMsg && (
              <div className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                {errorMsg}
              </div>
            )}

            {/* Itemized Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <th className="text-left py-2.5 px-4 font-semibold">Item</th>
                    <th className="text-center py-2.5 px-2 font-semibold">Qty</th>
                    <th className="text-right py-2.5 px-3 font-semibold">Rate</th>
                    <th className="text-right py-2.5 px-4 font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {aggregatedItems.map((item) => (
                    <tr key={item.menuItemId}>
                      <td className="py-2.5 px-4 text-slate-800 font-medium">{item.name}</td>
                      <td className="py-2.5 px-2 text-center font-mono-num text-slate-600">{item.qty}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                        {settings.currencySymbol}
                        {item.price}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                        {settings.currencySymbol}
                        {item.price * item.qty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-200 flex items-center justify-between text-sm text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono-num font-medium">
                  {settings.currencySymbol}
                  {subtotal}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="px-4 py-1.5 bg-slate-50/70 flex items-center justify-between text-xs text-emerald-700">
                  <span>
                    Discount ({appliedDiscount.type === 'percent' ? `${appliedDiscount.value}%` : 'Flat'})
                  </span>
                  <span className="font-mono-num font-medium">
                    -{settings.currencySymbol}
                    {discountAmount}
                  </span>
                </div>
              )}
              {extraAmount > 0 && (
                <div className="px-4 py-1.5 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
                  <span>{extraLabel || 'Extra Charge'}</span>
                  <span className="font-mono-num">
                    +{settings.currencySymbol}
                    {extraAmount}
                  </span>
                </div>
              )}
              {taxAmount > 0 && (
                <div className="px-4 py-1.5 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
                  <span>GST ({gstRate}%)</span>
                  <span className="font-mono-num">
                    +{settings.currencySymbol}
                    {taxAmount}
                  </span>
                </div>
              )}
              <div className="px-4 py-3.5 bg-slate-800 text-white flex items-center justify-between">
                <span className="font-display font-bold text-base">Grand Total</span>
                <span className="font-mono-num font-bold text-xl">
                  {settings.currencySymbol}
                  {grandTotal}
                </span>
              </div>
            </div>

            {!settledBill && (
              <>
                {/* Payment Method */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500 tracking-wide">Payment Method</div>
                  <div className="grid grid-cols-5 gap-2">
                    {PAYMENT_METHODS.map((method) => {
                      const active = paymentMethod === method;
                      return (
                        <button
                          key={method}
                          type="button"
                          onClick={() => {
                            setPaymentMethod(method);
                            if (method === 'UPI') setIncludeUpiQr(true);
                          }}
                          className={`py-2.5 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-orange-50 border-orange-500 text-orange-700'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {method}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Discount */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 tracking-wide">Discount</span>
                    {activeOffers.length > 0 && (
                      <div className="flex items-center gap-2 text-xs">
                        {activeOffers.slice(0, 2).map((off) => (
                          <button
                            key={off.id}
                            type="button"
                            onClick={() => handleApplyOffer(off)}
                            className="text-orange-600 hover:text-orange-700 font-medium underline underline-offset-2 cursor-pointer"
                          >
                            Use {off.code}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDiscountType('amount')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                          discountType === 'amount'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        {settings.currencySymbol}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscountType('percent')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                          discountType === 'percent'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        %
                      </button>
                    </div>
                    <input
                      type="number"
                      min="0"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      placeholder={discountType === 'amount' ? `Amount in ${settings.currencySymbol}` : 'Percentage %'}
                      className="flex-1 h-9 px-3 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-orange-500 font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={handleApplyDiscount}
                      className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                {/* Extra Charges & GST */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-500 tracking-wide">Extra Charge (Optional)</div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={extraLabel}
                        onChange={(e) => setExtraLabel(e.target.value)}
                        placeholder="Label (e.g. Service)"
                        className="w-1/2 h-9 px-3 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-orange-500"
                      />
                      <input
                        type="number"
                        min="0"
                        value={extraAmountInput}
                        onChange={(e) => setExtraAmountInput(e.target.value)}
                        placeholder={`${settings.currencySymbol}0`}
                        className="w-1/2 h-9 px-3 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-orange-500 font-mono-num"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-500 tracking-wide">Tax Option</div>
                    <button
                      type="button"
                      onClick={() => setApplyGst((v) => !v)}
                      className={`w-full h-9 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                        applyGst
                          ? 'bg-orange-50 border-orange-500 text-orange-700'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span>Include GST ({gstRate}%)</span>
                      <span>{applyGst ? 'Enabled' : 'Off'}</span>
                    </button>
                  </div>
                </div>

                {/* Bill QR Toggle */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500 tracking-wide">Bill QR on Printed Receipt</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIncludeUpiQr(false)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        !includeUpiQr
                          ? 'border-slate-900 bg-slate-50 text-slate-900'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm font-semibold">No QR</div>
                      <div className="text-xs text-slate-500 mt-0.5">Print standard itemized bill</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncludeUpiQr(true)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        includeUpiQr
                          ? 'border-orange-500 bg-orange-50/70 text-orange-950'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm font-semibold flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 text-orange-600" />
                        UPI Pay QR
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        Auto-fills {settings.currencySymbol}{grandTotal} on customer scan
                      </div>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right: Live 80mm Thermal Printer Receipt Preview */}
          <div className="lg:col-span-5 bg-slate-100/90 p-6 flex flex-col items-center justify-start">
            <div className="text-xs font-medium text-slate-500 mb-3 self-start">
              80mm Thermal Receipt Preview
            </div>

            <div
              id="thermal-receipt-print"
              className="w-full max-w-[310px] bg-white border border-slate-200 shadow-sm rounded-lg p-5 font-mono-num text-slate-900 text-xs"
            >
              <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
                <div className="text-sm font-bold tracking-tight uppercase">{settings.name}</div>
                <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">{settings.address}</div>
                <div className="text-[11px] text-slate-500">Ph: {settings.phone}</div>
                {settings.gstin && applyGst && (
                  <div className="text-[10px] text-slate-500 mt-0.5">GSTIN: {settings.gstin}</div>
                )}
              </div>

              <div className="flex justify-between text-[11px] mb-1">
                <span>Bill: {displayBillNumber}</span>
                <span>{displayTableName}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-600 border-b border-dashed border-slate-300 pb-2.5 mb-2.5">
                <span>Guest: {displayCustomer}</span>
                <span>{paymentMethod}</span>
              </div>

              <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2.5 mb-2.5">
                <div className="grid grid-cols-12 text-[10px] text-slate-500 font-semibold">
                  <span className="col-span-6">ITEM</span>
                  <span className="col-span-2 text-center">QTY</span>
                  <span className="col-span-4 text-right">AMT</span>
                </div>
                {aggregatedItems.map((item) => (
                  <div key={item.menuItemId} className="grid grid-cols-12 text-[11px] leading-tight">
                    <span className="col-span-6 pr-1 truncate">{item.name}</span>
                    <span className="col-span-2 text-center">{item.qty}</span>
                    <span className="col-span-4 text-right">
                      {settings.currencySymbol}
                      {(item.price * item.qty).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-slate-300 pb-2.5 mb-3">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>
                    {settings.currencySymbol}
                    {subtotal.toFixed(2)}
                  </span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span>
                      -{settings.currencySymbol}
                      {discountAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                {extraAmount > 0 && (
                  <div className="flex justify-between">
                    <span>{extraLabel || 'Extra'}</span>
                    <span>
                      +{settings.currencySymbol}
                      {extraAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                {taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span>GST ({gstRate}%)</span>
                    <span>
                      +{settings.currencySymbol}
                      {taxAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold pt-1.5 border-t border-slate-200">
                  <span>GRAND TOTAL</span>
                  <span>
                    {settings.currencySymbol}
                    {grandTotal.toFixed(2)}
                  </span>
                </div>
              </div>

              {includeUpiQr && grandTotal > 0 && (
                <div className="flex flex-col items-center pt-1 pb-2 border-b border-dashed border-slate-300 mb-2.5">
                  <div className="text-[11px] font-semibold mb-2">
                    Scan & Pay {settings.currencySymbol}
                    {grandTotal.toFixed(2)} via UPI
                  </div>
                  <QrCanvas
                    value={upiUri}
                    size={136}
                    alt={`UPI Payment QR for ${settings.currencySymbol}${grandTotal}`}
                  />
                  <div className="text-[10px] text-slate-500 mt-1.5">{settings.upiId}</div>
                </div>
              )}

              <div className="text-center text-[10px] text-slate-500 space-y-0.5">
                <div>Thank you for dining with us. Visit again!</div>
                <div>{displayDate}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedWhatsApp ? <Check className="w-4 h-4 text-emerald-600" /> : <MessageCircle className="w-4 h-4 text-emerald-600" />}
              {copiedWhatsApp ? 'Bill Text Copied' : 'WhatsApp'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Print / Save PDF
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              {settledBill ? 'Done' : 'Cancel'}
            </button>
            {!settledBill && (
              <button
                type="button"
                disabled={submitting || aggregatedItems.length === 0}
                onClick={handleSettleAndPrint}
                className="h-10 px-5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Printer className="w-4 h-4" />
                {submitting ? 'Settling…' : 'Print & Close Session'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
