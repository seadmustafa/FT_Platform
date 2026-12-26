export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly details: Record<string, unknown> = {}) {
    super(code);
  }
}

export interface ApiConfig {
  baseUrl: string;
  token: () => string | null;
  headers?: Record<string, string>;
  /** Sesioni skadoi ose u mbyll nga qendra. */
  onSignedOut?: () => void;
}

export type Api = ReturnType<typeof createApi>;

export function createApi({ baseUrl, token, headers, onSignedOut }: ApiConfig) {
  async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const auth = token();
    const form = typeof FormData !== 'undefined' && body instanceof FormData;
    let response: Response;
    try {
      response = await fetch(baseUrl + path, {
        method,
        headers: { ...headers, ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}) },
        body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'offline');
    }
    if (response.ok) return response;
    const problem = await response.json().catch(() => ({}));
    if (response.status === 401 && auth && !problem.code) onSignedOut?.();
    throw new ApiError(response.status, problem.code ?? (response.status === 403 ? 'forbidden' : response.status >= 500 ? 'server_error' : 'unknown'), problem.details ?? {});
  }
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const text = await (await send(method, path, body)).text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  return {
    file: async (path: string) => (await send('GET', path)).blob(),
    get: <T>(path: string) => request<T>('GET', path),
    post: <T = void>(path: string, body: unknown = {}) => request<T>('POST', path, body),
    put: <T = void>(path: string, body: unknown = {}) => request<T>('PUT', path, body),
    delete: <T = void>(path: string) => request<T>('DELETE', path),
  };
}

export function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const parts = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
