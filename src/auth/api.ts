// Klien API. Access token HANYA disimpan di memori (hilang saat tab ditutup/di-refresh);
// refresh token ada di cookie HttpOnly yang tidak terbaca oleh JavaScript.
export type Role = 'OWNER' | 'CASHIER';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  outletId: string | null;
  mustChangePassword: boolean;
}

interface SessionResponse {
  accessToken: string;
  expiresInSeconds: number;
  user: AuthUser;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

const BASE = '/api/v1';
/** Dikirim setiap kali sesuatu berhasil disimpan ke server; isian yang tadi diketik tidak lagi dianggap belum disimpan. */
export const SAVED_EVENT = 'brilink:tersimpan';
let accessToken: string | null = null;
/** 'lost' = sesi benar-benar berakhir. 'offline' = server belum bisa dihubungi; sesinya mungkin masih sah. */
export type RefreshResult = SessionResponse | 'lost' | 'offline';
let refreshing: Promise<RefreshResult> | null = null;
let onSessionLost: (() => void) | null = null;

export const setSessionLostHandler = (fn: (() => void) | null) => {
  onSessionLost = fn;
};

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, body.code ?? 'UNKNOWN', body.message ?? 'Terjadi kesalahan.', body);
  }
  return body as T;
}

const post = (path: string, body?: unknown, token?: string | null) =>
  fetch(BASE + path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

/** Tukar cookie refresh dengan access token baru. Panggilan bersamaan berbagi satu permintaan. */
export function refreshSession(): Promise<RefreshResult> {
  refreshing ??= (async () => {
    try {
      const res = await post('/auth/refresh');
      if (res.status === 401) {
        accessToken = null;
        return 'lost';
      }
      if (!res.ok) return 'offline'; // server sedang diperbarui atau database belum bangun
      const data = (await res.json()) as SessionResponse;
      accessToken = data.accessToken;
      return data;
    } catch {
      return 'offline';
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function login(username: string, password: string): Promise<AuthUser> {
  const data = await parse<SessionResponse>(await post('/auth/login', { username, password }));
  accessToken = data.accessToken;
  return data.user;
}

/** Lupa password kasir: mencatat permintaan untuk Owner. Jawaban selalu sama, ada atau tidaknya username. */
export async function forgotPassword(username: string): Promise<void> {
  const res = await post('/auth/forgot-password', { username });
  await parse<unknown>(res);
}

export async function logout(): Promise<void> {
  try {
    await post('/auth/logout');
  } finally {
    accessToken = null;
  }
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<AuthUser> {
  const data = await parse<SessionResponse>(
    await apiFetch('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
  );
  accessToken = data.accessToken;
  return data.user;
}

/** fetch terautentikasi: menambah token, dan bila 401 mencoba refresh sekali lalu mengulang. */
export async function apiFetch(
  path: string,
  opts: { method?: string; body?: unknown } = {},
): Promise<Response> {
  const run = (token: string | null) =>
    fetch(BASE + path, {
      method: opts.method ?? 'GET',
      credentials: 'same-origin',
      headers: {
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  let res = await run(accessToken);
  if (res.status === 401) {
    const renewed = await refreshSession();
    if (renewed === 'offline') throw new Error('Server belum bisa dihubungi. Coba lagi sebentar.');
    if (renewed === 'lost') {
      onSessionLost?.();
      return res;
    }
    res = await run(accessToken);
  }
  if (res.ok && opts.method && opts.method !== 'GET') window.dispatchEvent(new Event(SAVED_EVENT));
  return res;
}

export async function fetchMe(): Promise<AuthUser> {
  return parse<{ user: AuthUser }>(await apiFetch('/auth/me')).then((d) => d.user);
}

/** Panggilan JSON terautentikasi; melempar ApiError (dengan pesan Indonesia dari server) bila gagal. */
export async function apiJson<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  return parse<T>(await apiFetch(path, opts));
}
