// Talking to the shop server. Errors carry the server's message in "বাংলা / English" form, which
// localizeError() splits for the current language.

export class ApiError extends Error {
  status: number;
  code?: string;
  attemptsLeft?: number;
  constructor(status: number, message: string, extra: { code?: string; attemptsLeft?: number } = {}) {
    super(message);
    this.status = status;
    this.code = extra.code;
    this.attemptsLeft = extra.attemptsLeft;
  }
}

/** status 0: no internet or the server is down. */
export const isNetworkError = (e: unknown) => e instanceof ApiError && e.status === 0;
/** The session or phone is no longer accepted: sign in again. */
export const isAuthError = (e: unknown) => e instanceof ApiError && e.status === 401;

export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export async function request<T>(
  base: string, method: Method, path: string, auth: string | null, body?: unknown, f: typeof fetch = fetch,
): Promise<T> {
  let res: Response;
  try {
    res = await f(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', accept: 'application/json', ...(auth ? { authorization: auth } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'সার্ভারে পৌঁছানো যাচ্ছে না, ইন্টারনেট দেখুন / Can’t reach the server. Check your internet connection.');
  }
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* not JSON, e.g. a proxy error page */ }
  if (!res.ok) {
    const en = typeof json.error === 'string' ? json.error : `Server error (${res.status})`;
    const msg = typeof json.error_bn === 'string' ? `${json.error_bn} / ${en}` : en;
    throw new ApiError(res.status, msg, { code: json.code as string | undefined, attemptsLeft: json.attemptsLeft as number | undefined });
  }
  return json as T;
}

/** Builds "?a=1&b=x", leaving out empty values. */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v === true ? '1' : String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
