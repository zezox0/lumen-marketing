import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../lib/api';

/**
 * Minimal data-fetching hook: { data, loading, error, reload, setData }.
 * Pass url=null to skip. Params are serialised into the dependency key.
 */
export function useApi(url, params, { keepPrevious = true } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(!!url);
  const [error, setError] = useState(null);
  const key = url ? `${url}?${JSON.stringify(params ?? {})}` : null;
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!url) return;
    const n = ++seq.current;
    setLoading(true);
    setError(null);
    if (!keepPrevious) setData(null);
    try {
      const res = await api.get(url, { params: clean(params) });
      if (n === seq.current) setData(res.data);
    } catch (err) {
      if (n === seq.current) setError(errorMessage(err));
    } finally {
      if (n === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => { load(); }, [load]);
  return { data, loading, error, reload: load, setData };
}

const clean = (p) => (p ? Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length))) : undefined);

export function useDebounce(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Wraps an async action with loading state + toast-friendly error handling. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn) => {
    setBusy(true);
    try { return await fn(); } finally { setBusy(false); }
  }, []);
  return [busy, run];
}

/** Simple list-state helper for pages with filters + pagination. */
export function useListState(initial = {}) {
  const [state, setState] = useState({ page: 1, pageSize: 12, search: '', ...initial });
  const set = (patch) => setState((s) => ({ ...s, ...patch, page: 'page' in patch ? patch.page : 1 }));
  return [state, set];
}
