import { useState } from 'react';
import {
  Check,
  Copy,
  MessageCircle,
  MessageSquare,
  Printer,
  Save,
  Smartphone,
  X,
} from 'lucide-react';
import type { QrScanMode, RestaurantSettings, TableEntity } from '../types';
import { QrCanvas } from './QrCanvas';

export function buildTableQrPayload(params: {
  mode: QrScanMode;
  settings: RestaurantSettings;
  table: TableEntity;
  customText?: string;
  baseUrl?: string;
}): { qrValue: string; previewMessage: string; targetLabel: string } {
  const { mode, settings, table, customText, baseUrl } = params;
  const digits = (settings.whatsappNumber || settings.phone || '919835100290').replace(/\D/g, '');
  const defaultMsg =
    customText?.trim() ||
    `Hello ${settings.name}! I am at ${table.name}${table.pin ? ` (PIN: ${table.pin})` : ''}. Please share the menu / take my order.`;

  if (mode === 'whatsapp') {
    const encoded = encodeURIComponent(defaultMsg);
    return {
      qrValue: `https://wa.me/${digits}?text=${encoded}`,
      previewMessage: defaultMsg,
      targetLabel: `WhatsApp (+${digits})`,
    };
  }

  if (mode === 'sms') {
    const encoded = encodeURIComponent(defaultMsg);
    return {
      qrValue: `sms:+${digits}?body=${encoded}`,
      previewMessage: defaultMsg,
      targetLabel: `SMS Messages (+${digits})`,
    };
  }

  const origin =
    (settings.publicAppUrl || baseUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(
      /\/+$/,
      ''
    );
  const hotelParam = settings.hotelId ? `&hotel=${encodeURIComponent(settings.hotelId)}` : '';
  const url = `${origin}/?mode=menu${hotelParam}&table=${encodeURIComponent(table.id)}`;
  return {
    qrValue: url,
    previewMessage: `Automatically opens this website's Digital Menu for ${table.name} on mobile and sends live scan & order alerts to your dashboard.`,
    targetLabel: 'Website Digital Menu',
  };
}

interface TableQrModalProps {
  table: TableEntity;
  settings: RestaurantSettings;
  defaultBaseUrl?: string;
  onClose: () => void;
  onUpdateSettings: (payload: Partial<RestaurantSettings>) => Promise<unknown>;
  onOpenCustomerMenu: (tableId: string) => void;
}

export function TableQrModal({
  table,
  settings,
  defaultBaseUrl,
  onClose,
  onUpdateSettings,
  onOpenCustomerMenu,
}: TableQrModalProps) {
  const [mode, setMode] = useState<QrScanMode>(settings.qrMode || 'menu');
  const [phoneInput, setPhoneInput] = useState<string>(settings.whatsappNumber || '919835100290');
  const [customMessage, setCustomMessage] = useState<string>(
    `Hello ${settings.name}! I am at ${table.name}${table.pin ? ` (PIN: ${table.pin})` : ''}. Please share the menu / take my order.`
  );
  const [savedPhone, setSavedPhone] = useState(false);
  const [copied, setCopied] = useState(false);

  const liveSettings: RestaurantSettings = {
    ...settings,
    whatsappNumber: phoneInput.replace(/\D/g, '') || settings.whatsappNumber,
    qrMode: mode,
  };

  const { qrValue, previewMessage, targetLabel } = buildTableQrPayload({
    mode,
    settings: liveSettings,
    table,
    customText: customMessage,
    baseUrl: defaultBaseUrl,
  });

  const handleModeChange = async (next: QrScanMode) => {
    setMode(next);
    await onUpdateSettings({ qrMode: next });
  };

  const handleSaveNumber = async () => {
    const clean = phoneInput.replace(/[^\d]/g, '');
    if (!clean) return;
    await onUpdateSettings({ whatsappNumber: clean, qrMode: mode });
    setSavedPhone(true);
    setTimeout(() => setSavedPhone(false), 1800);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(qrValue);
    } catch {
      // Fallback
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {table.name} — Scannable Mobile QR
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Point your phone camera at this QR code to trigger an instant message
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close table QR modal"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left: Standee QR Preview */}
          <div className="md:col-span-5 bg-slate-50 p-6 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-slate-200">
            <div className="w-full max-w-[230px] bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="bg-gradient-to-br from-orange-600 to-red-600 text-white px-4 py-3.5 text-center">
                <div className="font-display font-bold text-sm">{settings.name}</div>
                <div className="text-xs text-orange-100 font-medium mt-0.5">{table.name}</div>
              </div>
              <div className="p-4 flex flex-col items-center text-center">
                <div className="text-[11px] font-medium text-slate-600 mb-2.5">
                  {mode === 'whatsapp'
                    ? 'Scan to send WhatsApp message'
                    : mode === 'sms'
                      ? 'Scan to send SMS message'
                      : 'Scan to open Digital Menu'}
                </div>
                <div className="p-2 rounded-xl border border-slate-200 bg-white">
                  <QrCanvas
                    value={qrValue}
                    size={164}
                    darkColor={mode === 'whatsapp' ? '#15803D' : mode === 'sms' ? '#1D4ED8' : '#C2410C'}
                    alt={`QR code for ${table.name}`}
                  />
                </div>
                <div className="mt-2.5 text-[11px] text-slate-500 font-mono-num">
                  {table.pin ? `Table PIN: ${table.pin}` : 'Ready to scan'}
                </div>
              </div>
            </div>
            <div className="mt-3 text-[11px] text-slate-500 text-center">
              Target: <span className="font-semibold text-slate-700">{targetLabel}</span>
            </div>
          </div>

          {/* Right: QR Behavior Controls */}
          <div className="md:col-span-7 p-6 space-y-4">
            {/* 3-Mode Selector */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-600">When scanned on mobile:</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleModeChange('menu')}
                  className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'menu'
                      ? 'bg-white text-orange-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Open Website
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('whatsapp')}
                  className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'whatsapp'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('sms')}
                  className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'sms'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  SMS Msg
                </button>
              </div>
            </div>

            {mode !== 'menu' ? (
              <>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Receiver Mobile Number (with Country Code)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="919835100290"
                      className="flex-1 h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-orange-500"
                    />
                    <button
                      type="button"
                      onClick={handleSaveNumber}
                      className="h-10 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {savedPhone ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
                      {savedPhone ? 'Saved' : 'Save'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Enter your own mobile number (e.g. <span className="font-mono-num">91XXXXXXXXXX</span>) and scan the QR on your phone — it opens {mode === 'whatsapp' ? 'WhatsApp' : 'SMS Messages'} pre-filled with this table&apos;s message!
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Auto-Filled Table Message
                  </label>
                  <textarea
                    rows={3}
                    value={customMessage}
                    onChange={(e) => setCustomMessage(e.target.value)}
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-orange-500 resize-none"
                  />
                </div>
              </>
            ) : (
              <div className="p-4 rounded-xl bg-orange-50/70 border border-orange-200/80 space-y-2">
                <div className="text-xs font-bold text-orange-900">Live Digital Menu + Auto Alert</div>
                <p className="text-xs text-orange-800/90 leading-relaxed">
                  {previewMessage} Guests can browse dishes with photos, send waiter calls, and submit PIN-verified orders directly to your dashboard.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied QR Link' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCustomerMenu(table.id);
                }}
                className="h-9 px-3.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Open Web Menu
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
