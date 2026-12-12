import axios from 'axios';
import { t } from '../i18n';

/** Axios instance: cookies for the session, double-submit CSRF header on writes. */
export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  // Header is set below: the cookie is "__Host-mm_csrf" in production and "mm_csrf" in development.
  xsrfCookieName: null,
});

export const readCookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.split('=')[1] ?? '';

api.interceptors.request.use((config) => {
  if (!['get', 'head', 'options'].includes((config.method ?? 'get').toLowerCase())) {
    const token = readCookie('__Host-mm_csrf') || readCookie('mm_csrf');
    if (token) config.headers.set('X-CSRF-Token', token);
  }
  return config;
});

/** Only http(s) links are rendered as clickable; anything else (javascript:, data:, …) becomes undefined. */
export const safeUrl = (u) => { try { return ['http:', 'https:'].includes(new URL(u).protocol) ? u : undefined; } catch { return undefined; } };

let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => (onUnauthorized = fn);

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && !err.config.url.startsWith('/auth/')) onUnauthorized?.();
    return Promise.reject(err);
  },
);

export const errorMessage = (err, fallback = 'Something went wrong') =>
  t(err?.response?.data?.error ?? (err?.message === 'Network Error' ? 'Cannot reach the server' : err?.message) ?? fallback);

export const fieldErrors = (err) => Object.fromEntries(Object.entries(err?.response?.data?.details?.fields ?? {}).map(([k, v]) => [k, t(v)]));

/** Triggers a browser download for a file endpoint (keeps the session cookie). */
export async function download(url, params) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const cd = res.headers['content-disposition'] ?? '';
  const name = decodeURIComponent(/filename="?([^";]+)"?/.exec(cd)?.[1] ?? 'download');
  const href = URL.createObjectURL(res.data);
  const a = Object.assign(document.createElement('a'), { href, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Server-sent events over POST (fetch streaming), used by the AI assistant. */
export async function streamPost(url, body, { onEvent, signal }) {
  const res = await fetch(`/api${url}`, {
    method: 'POST',
    credentials: 'include',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCookie('__Host-mm_csrf') || readCookie('mm_csrf') },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok || !res.body) {
    let msg = `Request failed (${res.status})`;
    try { msg = (await res.json()).error ?? msg; } catch { /* not JSON */ }
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const line = chunk.split('\n').find((l) => l.startsWith('data: '));
      if (line) onEvent(JSON.parse(line.slice(6)));
    }
  }
}
