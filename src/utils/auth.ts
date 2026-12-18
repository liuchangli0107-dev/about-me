const CLOUD_RUN_API_BASE = 'https://api-backend-j2llegs4ka-de.a.run.app';
const AUTH_TOKEN_KEY = 'portal_auth_token';

export type UserRole = 'admin' | 'member';

export interface AuthUser {
  readonly id: number;
  readonly username: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: UserRole;
  readonly is_active: boolean;
  readonly can_access_dns: boolean;
  readonly can_access_wesnoth: boolean;
  readonly last_login_at: string | null;
  readonly created_at: string | null;
}

export interface AdminDashboardStats {
  readonly total_users: number;
  readonly active_users: number;
  readonly admin_count: number;
  readonly member_count: number;
  readonly dns_enabled_count: number;
  readonly wesnoth_enabled_count: number;
  readonly dns_device_count: number;
  readonly latest_dns_recorded_at: string | null;
}

export interface CreateUserPayload {
  readonly username: string;
  readonly name: string;
  readonly email?: string;
  readonly password: string;
  readonly role: UserRole;
  readonly is_active: boolean;
  readonly can_access_dns: boolean;
  readonly can_access_wesnoth: boolean;
}

export interface UpdateUserPayload {
  readonly name?: string;
  readonly email?: string;
  readonly role?: UserRole;
  readonly is_active?: boolean;
  readonly can_access_dns?: boolean;
  readonly can_access_wesnoth?: boolean;
}

export function getApiEndpoint(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (typeof window === 'undefined') {
    return normalized;
  }
  const host = window.location.hostname;
  const usesSameOriginApi =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === 'home-dns-manager.web.app' ||
    host === 'home-dns-manager.firebaseapp.com';
  return usesSameOriginApi ? normalized : `${CLOUD_RUN_API_BASE}${normalized}`;
}

export function readAuthToken(): string | null {
  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    return token && token.trim() !== '' ? token.trim() : null;
  } catch {
    return null;
  }
}

export function saveAuthToken(token: string): void {
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // Ignore
  }
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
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
    // Fall through
  }
  return `${fallback}（HTTP ${response.status}）`;
}

async function authFetch(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(getApiEndpoint(path), {
    ...init,
    headers,
    cache: 'no-store',
  });
}

export async function loginWithCredentials(
  login: string,
  password: string,
): Promise<{ token: string; user: AuthUser }> {
  const response = await fetch(getApiEndpoint('/api/auth/login'), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    cache: 'no-store',
    body: JSON.stringify({ login: login.trim(), password }),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '登入失敗'));
  }

  return (await response.json()) as { token: string; user: AuthUser };
}

export async function fetchCurrentUser(token: string): Promise<AuthUser | null> {
  const response = await authFetch('/api/auth/me', token);
  if (response.status === 401 || response.status === 403) {
    return null;
  }
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '讀取會員狀態失敗'));
  }
  const data = (await response.json()) as { user: AuthUser };
  return data.user;
}

export async function logoutSession(token: string): Promise<void> {
  try {
    await authFetch('/api/auth/logout', token, { method: 'POST' });
  } catch {
    // Ignore network errors during logout
  }
}

export async function changeMyPassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const response = await authFetch('/api/auth/change-password', token, {
    method: 'POST',
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '修改密碼失敗'));
  }
}

export async function fetchAdminDashboard(token: string): Promise<AdminDashboardStats> {
  const response = await authFetch('/api/admin/dashboard', token);
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '載入儀表板失敗'));
  }
  const data = (await response.json()) as { stats: AdminDashboardStats };
  return data.stats;
}

export async function fetchAdminUsers(
  token: string,
  filters: { q?: string; role?: string; status?: string } = {},
): Promise<AuthUser[]> {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.role && filters.role !== 'all') params.set('role', filters.role);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  const qs = params.toString();
  const response = await authFetch(`/api/admin/users${qs ? `?${qs}` : ''}`, token);
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '載入會員列表失敗'));
  }
  const data = (await response.json()) as { users: AuthUser[] };
  return data.users;
}

export async function createAdminUser(
  token: string,
  payload: CreateUserPayload,
): Promise<AuthUser> {
  const response = await authFetch('/api/admin/users', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '建立會員失敗'));
  }
  const data = (await response.json()) as { user: AuthUser };
  return data.user;
}

export async function updateAdminUser(
  token: string,
  userId: number,
  payload: UpdateUserPayload,
): Promise<AuthUser> {
  const response = await authFetch(`/api/admin/users/${userId}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '更新會員失敗'));
  }
  const data = (await response.json()) as { user: AuthUser };
  return data.user;
}

export async function resetAdminUserPassword(
  token: string,
  userId: number,
  password: string,
): Promise<void> {
  const response = await authFetch(`/api/admin/users/${userId}/reset-password`, token, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '重設密碼失敗'));
  }
}

export async function deleteAdminUser(token: string, userId: number): Promise<void> {
  const response = await authFetch(`/api/admin/users/${userId}`, token, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, '刪除會員失敗'));
  }
}
