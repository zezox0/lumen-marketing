/** Small fetch wrapper for provider APIs: JSON, timeouts, and readable errors (never leaks tokens). */
export class ProviderError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export async function api(url, { method = 'GET', headers = {}, body, form, timeoutMs = 20000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      signal: ctrl.signal,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...headers },
      body: body ? JSON.stringify(body) : form ? new URLSearchParams(form).toString() : undefined,
    });
    const text = await res.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 500) }; }
    if (!res.ok) {
      const msg = data?.error?.message || data?.error_description || data?.error?.status || (typeof data?.error === 'string' ? data.error : null) || `HTTP ${res.status}`;
      throw new ProviderError(String(msg).slice(0, 300), res.status, data);
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') throw new ProviderError('The provider did not respond in time', 504);
    if (err instanceof ProviderError) throw err;
    throw new ProviderError(`Network error contacting provider: ${err.message}`, 502);
  } finally {
    clearTimeout(t);
  }
}
