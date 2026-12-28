/**
 * Persistent browser device identifier used for staff Trusted Device Lock.
 * Backed by localStorage, a long-lived SameSite=Lax cookie, and an in-memory cache
 * so transient storage restrictions never regenerate the device ID and log staff out.
 * This is NOT a session/auth token.
 */
const DEVICE_ID_KEY = 'myclass_device_id';
const DEVICE_ID_PATTERN = /^[a-zA-Z0-9_-]{12,64}$/;
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

let cachedDeviceId: string | null = null;

function readCookie(name: string): string | null {
  try {
    if (typeof document === 'undefined' || !document.cookie) return null;
    const prefix = `${encodeURIComponent(name)}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
  } catch {
    // ignore cookie read errors
  }
  return null;
}

function writeCookie(name: string, value: string): void {
  try {
    if (typeof document === 'undefined') return;
    const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Max-Age=${ONE_YEAR_SECONDS}; Path=/; SameSite=Lax${secure}`;
  } catch {
    // ignore cookie write errors
  }
}

export function getOrCreateDeviceId(): string {
  if (cachedDeviceId && DEVICE_ID_PATTERN.test(cachedDeviceId)) {
    return cachedDeviceId;
  }

  // 1. Check localStorage first
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && DEVICE_ID_PATTERN.test(existing)) {
      cachedDeviceId = existing;
      writeCookie(DEVICE_ID_KEY, existing);
      return existing;
    }
  } catch {
    // ignore localStorage read errors
  }

  // 2. Fallback to long-lived cookie if localStorage was cleared
  const fromCookie = readCookie(DEVICE_ID_KEY);
  if (fromCookie && DEVICE_ID_PATTERN.test(fromCookie)) {
    cachedDeviceId = fromCookie;
    try {
      window.localStorage.setItem(DEVICE_ID_KEY, fromCookie);
    } catch {
      // ignore localStorage write errors
    }
    return fromCookie;
  }

  // 3. Fallback to sessionStorage before minting a new ID
  try {
    const fromSession = window.sessionStorage.getItem(DEVICE_ID_KEY);
    if (fromSession && DEVICE_ID_PATTERN.test(fromSession)) {
      cachedDeviceId = fromSession;
      try {
        window.localStorage.setItem(DEVICE_ID_KEY, fromSession);
      } catch {
        // ignore
      }
      writeCookie(DEVICE_ID_KEY, fromSession);
      return fromSession;
    }
  } catch {
    // ignore sessionStorage read errors
  }

  // 4. Generate a new persistent device ID and store in every available layer
  try {
    const bytes = new Uint8Array(12);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const generated = `dev_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    cachedDeviceId = generated;
    try {
      window.localStorage.setItem(DEVICE_ID_KEY, generated);
    } catch {
      // ignore
    }
    try {
      window.sessionStorage.setItem(DEVICE_ID_KEY, generated);
    } catch {
      // ignore
    }
    writeCookie(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    if (!cachedDeviceId) {
      cachedDeviceId = `dev_ephemeral_${Date.now().toString(36)}`;
    }
    return cachedDeviceId;
  }
}

export function getDeviceLabel(): string {
  try {
    const ua = navigator.userAgent || '';
    let os = 'Unknown Device';
    if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone/i.test(ua)) os = 'iPhone';
    else if (/iPad/i.test(ua)) os = 'iPad';
    else if (/Windows/i.test(ua)) os = 'Windows PC';
    else if (/Macintosh|Mac OS/i.test(ua)) os = 'Mac';
    else if (/Linux/i.test(ua)) os = 'Linux PC';

    let browser = 'Browser';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';

    return `${os} · ${browser}`;
  } catch {
    return 'Unknown Browser';
  }
}
