import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Printer,
  Save,
  Smartphone,
  X,
} from 'lucide-react';
import type { RestaurantSettings } from '../types';
import { QrCanvas } from './QrCanvas';

interface MasterQrModalProps {
  settings: RestaurantSettings;
  defaultBaseUrl: string;
  onClose: () => void;
  onUpdateSettings: (payload: Partial<RestaurantSettings>) => Promise<unknown>;
  onOpenGuestMenu: () => void;
}

export function MasterQrModal({
  settings,
  defaultBaseUrl,
  onClose,
  onUpdateSettings,
  onOpenGuestMenu,
}: MasterQrModalProps) {
  const [targetType, setTargetType] = useState<'guest_menu' | 'full_website'>('guest_menu');
  const [urlInput, setUrlInput] = useState<string>(settings.publicAppUrl || defaultBaseUrl);
  const [savedUrl, setSavedUrl] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!urlInput && defaultBaseUrl) {
      setUrlInput(defaultBaseUrl);
    }
  }, [defaultBaseUrl, urlInput]);

  const cleanBase = (urlInput.trim() || defaultBaseUrl).replace(/\/+$/, '');
  const hotelParam = settings.hotelId ? `&hotel=${encodeURIComponent(settings.hotelId)}` : '';
  const finalQrUrl =
    targetType === 'guest_menu' ? `${cleanBase}/?mode=menu${hotelParam}` : `${cleanBase}/`;

  const handleSaveBaseUrl = async () => {
    await onUpdateSettings({ publicAppUrl: cleanBase });
    setSavedUrl(true);
    setTimeout(() => setSavedUrl(false), 1800);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(finalQrUrl);
    } catch {
      // Fallback
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPng = async () => {
    try {
      const dataUrl = await QRCode.toDataURL(finalQrUrl, {
        width: 900,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#111827', light: '#FFFFFF' },
      });
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${settings.name.toLowerCase().replace(/\s+/g, '-')}-website-qr.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // Silent fallback
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              All-in-One Website QR Code
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Scan this single QR code on any mobile phone to open this website automatically
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close website QR modal"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left: High-Contrast Scannable Master QR Standee */}
          <div className="md:col-span-5 bg-slate-50 p-6 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-slate-200">
            <div className="w-full max-w-[240px] bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="bg-gradient-to-br from-orange-600 to-red-600 text-white px-4 py-4 text-center">
                <div className="font-display font-bold text-base tracking-tight">{settings.name}</div>
                <div className="text-[11px] text-orange-100 mt-0.5">
                  {targetType === 'guest_menu' ? 'Scan to Open Menu & Order' : 'Scan to Open Full Website'}
                </div>
              </div>
              <div className="p-5 flex flex-col items-center text-center">
                <div className="p-2.5 rounded-xl border border-slate-200 bg-white">
                  <QrCanvas
                    value={finalQrUrl}
                    size={176}
                    darkColor="#111827"
                    alt={`Master Website QR for ${settings.name}`}
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-3 leading-snug">
                  Point mobile camera here to launch automatically
                </p>
              </div>
            </div>
          </div>

          {/* Right: Target Mode, URL Control & Download Actions */}
          <div className="md:col-span-7 p-6 space-y-5">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-600">What opens when scanned?</div>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setTargetType('guest_menu')}
                  className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    targetType === 'guest_menu'
                      ? 'bg-white text-orange-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Customer Menu
                </button>
                <button
                  type="button"
                  onClick={() => setTargetType('full_website')}
                  className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    targetType === 'full_website'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  Full Website
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                {targetType === 'guest_menu'
                  ? 'One QR code works for all tables — guests pick their table number right inside the mobile menu and place orders.'
                  : 'Opens the complete DineQR website directly (Owner Dashboard, Manager Dashboard & Digital Menu).'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Website URL encoded in QR
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://your-app-url.run.app"
                  className="flex-1 h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono-num focus:outline-none focus:border-orange-500"
                />
                <button
                  type="button"
                  onClick={handleSaveBaseUrl}
                  className="h-10 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {savedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
                  {savedUrl ? 'Saved' : 'Save'}
                </button>
              </div>
              <div className="text-[11px] text-slate-500 font-mono-num break-all bg-slate-50 border border-slate-200/70 rounded-lg px-2.5 py-1.5">
                {finalQrUrl}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="h-10 px-3.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download QR PNG
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Link Copied' : 'Copy Website Link'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print Standee
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGuestMenu();
                }}
                className="h-10 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                Preview Mobile View
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
