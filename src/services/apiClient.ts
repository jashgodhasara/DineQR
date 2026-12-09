// Clean REST API client structured for swapping to Laravel / Node + AWS RDS/S3 later.
// Authentication Bearer token is held strictly in JS memory (never localStorage/sessionStorage).

let memoryAuthToken: string | null = null;
let memoryHotelId: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function setActiveHotelHeader(hotelId: string | null): void {
  memoryHotelId = hotelId;
}

export function getActiveHotelHeader(): string | null {
  return memoryHotelId;
}

export function onUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers || {});
  const isBinaryBody =
    options?.body instanceof ArrayBuffer ||
    options?.body instanceof Blob ||
    options?.body instanceof FormData;

  if (!isBinaryBody && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  if (memoryHotelId && !headers.has('X-Hotel-Id')) {
    headers.set('X-Hotel-Id', memoryHotelId);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  if (res.status === 401 && unauthorizedHandler && !url.startsWith('/api/auth/')) {
    unauthorizedHandler();
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : 'Request failed';
    throw new Error(errMsg);
  }

  return data as T;
}

export async function downloadAuthenticatedFile(
  url: string,
  fallbackFilename: string
): Promise<void> {
  const headers = new Headers();
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  if (memoryHotelId) {
    headers.set('X-Hotel-Id', memoryHotelId);
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    let msg = 'Unable to download file.';
    try {
      const errData = (await res.json()) as { error?: string };
      if (errData?.error) msg = errData.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
