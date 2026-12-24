import { getApiEndpoint } from './auth';

export type QuotaForceMode = 'auto' | 'force_block' | 'force_allow';
export type QuotaGroupStatus = 'active' | 'blocked' | 'force_block' | 'force_allow' | 'disabled';
export type QuotaApiMode = 'remote' | 'local';

export interface QuotaDeviceSummary {
  readonly device_name: string;
  readonly global_enabled: boolean;
  readonly revision: number;
  readonly last_sync_at: string | null;
  readonly group_count: number;
  readonly block_file_count: number;
}

export interface QuotaDeviceMeta {
  readonly device_name: string;
  readonly revision: number;
  readonly last_sync_at: string | null;
}

export interface QuotaSettings {
  readonly global_enabled: boolean;
  readonly default_gap_threshold: number;
  readonly telegram_notify_enabled: boolean;
}

export interface QuotaGroup {
  readonly id: number;
  readonly group_name: string;
  readonly enabled: boolean;
  readonly weekday_limit: number;
  readonly weekend_limit: number;
  readonly base_limit: number;
  readonly extra_minutes: number;
  readonly total_limit: number;
  readonly used_minutes: number;
  readonly remaining_minutes: number;
  readonly gap_threshold: number;
  readonly domains: readonly string[];
  readonly force_mode: QuotaForceMode;
  readonly is_blocked: boolean;
  readonly status: QuotaGroupStatus;
  readonly sort_order: number;
  readonly updated_at: string | null;
}

export interface QuotaBlockFileStatus {
  readonly exists: boolean;
  readonly path?: string;
  readonly count: number;
  readonly header: string | null;
  readonly domains: readonly string[];
  readonly corefile_mounted: boolean;
}

export interface QuotaSyncResult {
  readonly ran: boolean;
  readonly ok: boolean;
  readonly output: string;
}

export interface QuotaStatePayload {
  readonly mode?: QuotaApiMode;
  readonly date: string;
  readonly is_weekend: boolean;
  readonly devices?: readonly QuotaDeviceSummary[];
  readonly selected_device?: string | null;
  readonly device_meta?: QuotaDeviceMeta | null;
  readonly settings: QuotaSettings;
  readonly groups: readonly QuotaGroup[];
  readonly block_file: QuotaBlockFileStatus;
  readonly sync?: QuotaSyncResult | null;
}

export interface CreateQuotaGroupPayload {
  readonly group_name: string;
  readonly enabled?: boolean;
  readonly weekday_limit: number;
  readonly weekend_limit: number;
  readonly gap_threshold?: number;
  readonly domains: readonly string[];
  readonly force_mode?: QuotaForceMode;
}

export interface UpdateQuotaGroupPayload {
  readonly group_name?: string;
  readonly enabled?: boolean;
  readonly weekday_limit?: number;
  readonly weekend_limit?: number;
  readonly gap_threshold?: number;
  readonly domains?: readonly string[];
  readonly force_mode?: QuotaForceMode;
}

export function isLocalHostEnvironment(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

async function parseError(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.error === 'string' && data.error) {
      return data.error;
    }
    if (typeof data?.message === 'string' && data.message) {
      return data.message;
    }
    if (data?.errors && typeof data.errors === 'object') {
      const firstKey = Object.keys(data.errors)[0];
      const firstVal = data.errors[firstKey];
      if (Array.isArray(firstVal) && typeof firstVal[0] === 'string') {
        return firstVal[0];
      }
    }
  } catch {
    // Ignore parse failure
  }
  return `${fallback}（HTTP ${response.status}）`;
}

async function requestQuotaApi(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<QuotaStatePayload> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(getApiEndpoint(path), {
    ...init,
    headers,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(await parseError(response, '本機配額 API 請求失敗'));
  }

  return (await response.json()) as QuotaStatePayload;
}

function quotaBasePath(mode: QuotaApiMode): string {
  return mode === 'remote' ? '/api/dns-quota' : '/api/local/dns-quota';
}

export function fetchLocalDnsQuota(
  token: string,
  mode: QuotaApiMode = 'local',
  deviceName?: string,
): Promise<QuotaStatePayload> {
  const base = quotaBasePath(mode);
  const query =
    mode === 'remote' && deviceName
      ? `?device=${encodeURIComponent(deviceName)}`
      : '';
  return requestQuotaApi(`${base}${query}`, token);
}

export function updateLocalDnsQuotaSettings(
  token: string,
  payload: Partial<QuotaSettings>,
  mode: QuotaApiMode = 'local',
  deviceName?: string,
): Promise<QuotaStatePayload> {
  const body = mode === 'remote' ? { ...payload, device_name: deviceName } : payload;
  return requestQuotaApi(`${quotaBasePath(mode)}/settings`, token, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function createLocalDnsQuotaGroup(
  token: string,
  payload: CreateQuotaGroupPayload,
  mode: QuotaApiMode = 'local',
  deviceName?: string,
): Promise<QuotaStatePayload> {
  const body = mode === 'remote' ? { ...payload, device_name: deviceName } : payload;
  return requestQuotaApi(`${quotaBasePath(mode)}/groups`, token, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateLocalDnsQuotaGroup(
  token: string,
  id: number,
  payload: UpdateQuotaGroupPayload,
  mode: QuotaApiMode = 'local',
): Promise<QuotaStatePayload> {
  return requestQuotaApi(`${quotaBasePath(mode)}/groups/${id}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteLocalDnsQuotaGroup(
  token: string,
  id: number,
  mode: QuotaApiMode = 'local',
): Promise<QuotaStatePayload> {
  return requestQuotaApi(`${quotaBasePath(mode)}/groups/${id}`, token, {
    method: 'DELETE',
  });
}

export function extendLocalDnsQuotaGroup(
  token: string,
  id: number,
  payload: { minutes?: number; reset?: boolean },
  mode: QuotaApiMode = 'local',
): Promise<QuotaStatePayload> {
  return requestQuotaApi(`${quotaBasePath(mode)}/groups/${id}/extend`, token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function syncLocalDnsQuota(token: string): Promise<QuotaStatePayload> {
  return requestQuotaApi('/api/local/dns-quota/sync', token, {
    method: 'POST',
  });
}

export function cloneRemoteDnsQuotaDevice(
  token: string,
  targetDevice: string,
  sourceDevice: string,
): Promise<QuotaStatePayload> {
  return requestQuotaApi(`/api/dns-quota/devices/${encodeURIComponent(targetDevice)}/clone`, token, {
    method: 'POST',
    body: JSON.stringify({ source_device: sourceDevice }),
  });
}
