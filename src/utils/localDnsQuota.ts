import { getApiEndpoint } from './auth';

export type QuotaForceMode = 'auto' | 'force_block' | 'force_allow';
export type QuotaGroupStatus = 'active' | 'blocked' | 'force_block' | 'force_allow' | 'disabled';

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
  readonly date: string;
  readonly is_weekend: boolean;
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

export function fetchLocalDnsQuota(token: string): Promise<QuotaStatePayload> {
  return requestQuotaApi('/api/local/dns-quota', token);
}

export function updateLocalDnsQuotaSettings(
  token: string,
  payload: Partial<QuotaSettings>,
): Promise<QuotaStatePayload> {
  return requestQuotaApi('/api/local/dns-quota/settings', token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function createLocalDnsQuotaGroup(
  token: string,
  payload: CreateQuotaGroupPayload,
): Promise<QuotaStatePayload> {
  return requestQuotaApi('/api/local/dns-quota/groups', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateLocalDnsQuotaGroup(
  token: string,
  id: number,
  payload: UpdateQuotaGroupPayload,
): Promise<QuotaStatePayload> {
  return requestQuotaApi(`/api/local/dns-quota/groups/${id}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteLocalDnsQuotaGroup(
  token: string,
  id: number,
): Promise<QuotaStatePayload> {
  return requestQuotaApi(`/api/local/dns-quota/groups/${id}`, token, {
    method: 'DELETE',
  });
}

export function extendLocalDnsQuotaGroup(
  token: string,
  id: number,
  payload: { minutes?: number; reset?: boolean },
): Promise<QuotaStatePayload> {
  return requestQuotaApi(`/api/local/dns-quota/groups/${id}/extend`, token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function syncLocalDnsQuota(token: string): Promise<QuotaStatePayload> {
  return requestQuotaApi('/api/local/dns-quota/sync', token, {
    method: 'POST',
  });
}
