export interface MonitorTokenData {
  token: string;
  timestamp: number;
}

export type VerifyTokenResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'unauthorized' | 'network' | 'invalid_response';
      message: string;
    };

export const MONITOR_TOKEN_STORAGE_KEY = 'monitor_token_data';
export const MONITOR_TOKEN_TTL_MS = 60 * 60 * 1000;

const CLOUD_RUN_API_BASE = 'https://api-backend-515652614351.asia-east1.run.app';
const SAME_ORIGIN_API_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  'home-dns-manager.web.app',
  'home-dns-manager.firebaseapp.com',
]);

export function getDnsApiUrl(): string {
  const envBase = import.meta.env.VITE_API_BASE_URL?.trim();
  if (envBase) {
    return `${envBase.replace(/\/+$/, '')}/api/dns`;
  }
  if (typeof window !== 'undefined' && SAME_ORIGIN_API_HOSTS.has(window.location.hostname)) {
    return '/api/dns';
  }
  return `${CLOUD_RUN_API_BASE}/api/dns`;
}

export function readValidMonitorToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const savedDataString = window.localStorage.getItem(MONITOR_TOKEN_STORAGE_KEY);
  if (!savedDataString) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(savedDataString);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as MonitorTokenData).token !== 'string' ||
      !(parsed as MonitorTokenData).token.trim() ||
      typeof (parsed as MonitorTokenData).timestamp !== 'number' ||
      !Number.isFinite((parsed as MonitorTokenData).timestamp)
    ) {
      window.localStorage.removeItem(MONITOR_TOKEN_STORAGE_KEY);
      return null;
    }

    const { token, timestamp } = parsed as MonitorTokenData;
    if (Date.now() - timestamp > MONITOR_TOKEN_TTL_MS) {
      window.localStorage.removeItem(MONITOR_TOKEN_STORAGE_KEY);
      return null;
    }

    return token.trim();
  } catch {
    window.localStorage.removeItem(MONITOR_TOKEN_STORAGE_KEY);
    return null;
  }
}

export function saveMonitorToken(token: string): string {
  const trimmed = token.trim();
  const payload: MonitorTokenData = {
    token: trimmed,
    timestamp: Date.now(),
  };
  window.localStorage.setItem(MONITOR_TOKEN_STORAGE_KEY, JSON.stringify(payload));
  return trimmed;
}

export function clearMonitorToken(): void {
  window.localStorage.removeItem(MONITOR_TOKEN_STORAGE_KEY);
}

export async function verifyMonitorToken(
  token: string,
  signal?: AbortSignal,
): Promise<VerifyTokenResult> {
  const trimmed = token.trim();
  if (!trimmed) {
    return {
      ok: false,
      reason: 'unauthorized',
      message: '請輸入有效的訪問暗號',
    };
  }

  try {
    const response = await fetch(getDnsApiUrl(), {
      cache: 'no-store',
      headers: {
        'X-Monitor-Token': trimmed,
        Accept: 'application/json',
      },
      signal,
    });

    if (response.status === 401) {
      return {
        ok: false,
        reason: 'unauthorized',
        message: '訪問暗號錯誤或已失效，請重新輸入',
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        reason: 'network',
        message: `暗號驗證失敗（HTTP ${response.status}）`,
      };
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        reason: 'invalid_response',
        message: '驗證 API 回傳格式異常（非 JSON）',
      };
    }

    return { ok: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      reason: 'network',
      message: '無法連線至驗證伺服器，請稍後再試',
    };
  }
}
