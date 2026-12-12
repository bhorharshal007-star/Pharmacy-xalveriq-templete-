// Small fetch wrapper. Same-origin only; the CSRF token comes from /api/auth/session.
export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { field: string; message: string }[],
  ) {
    super(message);
  }
}

let csrfToken: string | null = null;
export function setCsrf(token: string | null) {
  csrfToken = token;
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(init.json);
  }
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && csrfToken) headers.set('x-csrf-token', csrfToken);
  let res: Response;
  try {
    res = await fetch(path, { ...init, body, headers, credentials: 'same-origin' });
  } catch {
    throw new ApiFailure(0, 'network', 'network');
  }
  const ct = res.headers.get('content-type') ?? '';
  const data = ct.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const err = (data as { error?: { code: string; message: string; details?: { field: string; message: string }[] } } | null)?.error;
    if (res.status === 401 && path.startsWith('/api/owner')) window.dispatchEvent(new Event('xps:unauthenticated'));
    throw new ApiFailure(res.status, err?.code ?? 'http_error', err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return data as T;
}

export function errorText(e: unknown, t: (k: 'err.network' | 'common.error') => string): string {
  if (e instanceof ApiFailure) {
    if (e.code === 'network') return t('err.network');
    const details = e.details?.length ? ' ' + e.details.map((d) => `${d.field ? d.field + ': ' : ''}${d.message}`).join('; ') : '';
    return e.message + details;
  }
  return t('common.error');
}

/** Triggers a real file download of an authenticated GET endpoint. */
export async function download(path: string, fallbackName: string) {
  const res = await fetch(path, { credentials: 'same-origin' });
  if (!res.ok) throw new ApiFailure(res.status, 'download_failed', `Download failed (${res.status})`);
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? fallbackName;
  saveBlob(blob, name);
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
