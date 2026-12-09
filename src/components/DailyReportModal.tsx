import { Printer, X } from 'lucide-react';
import type { AppState } from '../types';

export function DailyReportModal({
  state,
  onClose,
}: {
  state: AppState;
  onClose: () => void;
}) {
  const activeBills = state.bills.filter((b) => !b.voided);
  const voidedBills = state.bills.filter((b) => b.voided);
  const totalSales = activeBills.reduce((sum, b) => sum + b.grandTotal, 0);
  const totalDiscounts = activeBills.reduce((sum, b) => sum + b.discountAmount, 0);
  const totalTax = activeBills.reduce((sum, b) => sum + b.taxAmount, 0);

  const byChannel = ['UPI', 'Cash', 'Card', 'Swiggy', 'Zomato'].map((method) => {
    const matches = activeBills.filter((b) => b.paymentMethod === method);
    return {
      method,
      count: matches.length,
      total: matches.reduce((s, b) => s + b.grandTotal, 0),
    };
  });

  const cur = state.settings.currencySymbol;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between print:hidden">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Printable Daily Sales &amp; Settlement Summary
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Snapshot generated at{' '}
              <span className="font-mono-num">
                {new Date().toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Report
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close summary modal"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="border-b border-slate-200 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">{state.settings.name}</h3>
              <p className="text-xs text-slate-500">{state.settings.address}</p>
              {state.settings.gstin && (
                <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                  GSTIN: {state.settings.gstin}
                </p>
              )}
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Net Settled Sales</div>
              <div className="font-mono-num text-2xl font-bold text-slate-900">
                {cur}
                {totalSales.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-num">
                {activeBills.length} settled · {voidedBills.length} voided
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">Total Discounts</div>
              <div className="font-mono-num text-base font-bold text-slate-900 mt-0.5">
                {cur}
                {totalDiscounts.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">Tax Collected (GST)</div>
              <div className="font-mono-num text-base font-bold text-slate-900 mt-0.5">
                {cur}
                {totalTax.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">Open Table Orders</div>
              <div className="font-mono-num text-base font-bold text-slate-900 mt-0.5">
                {state.orders.filter((o) => !o.billed && o.status !== 'cancelled').length}
              </div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
              Payment Channel Reconciliation
            </div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100">
                {byChannel.map((row) => (
                  <tr key={row.method}>
                    <td className="py-2.5 px-4 font-semibold text-slate-800">{row.method}</td>
                    <td className="py-2.5 px-4 text-slate-500 font-mono-num">
                      {row.count} bills
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">
                      {cur}
                      {row.total.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
              Recent Bills ({state.bills.length})
            </div>
            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-xs">
                <tbody className="divide-y divide-slate-100">
                  {state.bills.map((b) => (
                    <tr key={b.id} className={b.voided ? 'bg-red-50/50 text-red-800' : ''}>
                      <td className="py-2 px-4 font-mono-num font-bold">{b.billNumber}</td>
                      <td className="py-2 px-4">{b.tableName} · {b.customerName}</td>
                      <td className="py-2 px-4">{b.voided ? 'VOIDED' : b.paymentMethod}</td>
                      <td className="py-2 px-4 text-right font-mono-num font-bold">
                        {cur}
                        {b.grandTotal}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
