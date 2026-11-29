import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCanvasProps {
  value: string;
  size?: number;
  darkColor?: string;
  lightColor?: string;
  className?: string;
  alt?: string;
}

export function QrCanvas({
  value,
  size = 180,
  darkColor = '#111827',
  lightColor = '#FFFFFF',
  className = '',
  alt = 'Scannable QR Code',
}: QrCanvasProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: darkColor,
        light: lightColor,
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size, darkColor, lightColor]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center bg-slate-100 rounded-lg text-xs text-slate-400 ${className}`}
      >
        Generating QR…
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={alt}
      className={`block rounded-md ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  billNumber: string;
}): string {
  const pa = encodeURIComponent(params.upiId || 'hotelannpurna@okaxis');
  const pn = encodeURIComponent(params.payeeName || 'Hotel Annpurna');
  const am = params.amount.toFixed(2);
  const tn = encodeURIComponent(`Bill ${params.billNumber}`);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}
