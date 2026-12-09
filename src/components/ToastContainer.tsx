import { useCallback, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ToastItem, ToastKind } from '../types';

export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (kind: ToastKind, title: string, detail?: string) => {
      const id = `toast-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      setToasts((prev) => [{ id, kind, title, detail }, ...prev].slice(0, 4));
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  return { toasts, pushToast, dismissToast };
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[70] w-full max-w-sm space-y-2 pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const tone =
          toast.kind === 'success'
            ? 'bg-white border-emerald-200 text-slate-900'
            : toast.kind === 'error'
              ? 'bg-white border-red-200 text-slate-900'
              : toast.kind === 'warning'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-white border-slate-200 text-slate-900';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl border shadow-lg px-4 py-3 flex items-start gap-3 ${tone}`}
          >
            <div className="mt-0.5 shrink-0">
              {toast.kind === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
              {toast.kind === 'error' && <XCircle className="w-4 h-4 text-red-600" />}
              {toast.kind === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-600" />}
              {toast.kind === 'info' && <Info className="w-4 h-4 text-blue-600" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold leading-snug">{toast.title}</div>
              {toast.detail && (
                <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">{toast.detail}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss toast"
              className="text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
