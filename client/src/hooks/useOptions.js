import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const cache = new Map();

/** Lookup lists for selects/pickers, fetched once per session and only when permitted. */
export function useOptions(kinds = []) {
  const { can, canAny } = useAuth();
  const [opts, setOpts] = useState({});
  const key = kinds.join(',');
  useEffect(() => {
    let alive = true;
    const loaders = {
      clients: () => can('view_clients') && api.get('/clients', { params: { pageSize: 100, sortBy: 'name', sortDir: 'asc' } }).then((r) => r.data.items.map((c) => ({ value: c.id, label: c.name }))),
      users: () => canAny('assign_campaigns', 'manage_tasks', 'manage_employees', 'manage_content', 'create_campaigns') && api.get('/users/options').then((r) => r.data.items.map((u) => ({ value: u.id, label: u.fullName, hint: u.jobTitle }))),
      teams: () => api.get('/teams').then((r) => r.data.items.map((t) => ({ value: t.id, label: t.name }))),
      campaigns: () => can('view_campaigns') && api.get('/campaigns', { params: { pageSize: 100, sortBy: 'name', sortDir: 'asc' } }).then((r) => r.data.items.map((c) => ({ value: c.id, label: c.name }))),
      audiences: () => can('view_audiences') && api.get('/audiences', { params: { pageSize: 100, sortBy: 'name', sortDir: 'asc' } }).then((r) => r.data.items.map((a) => ({ value: a.id, label: a.name }))),
    };
    Promise.all(kinds.map(async (k) => {
      if (!cache.has(k)) cache.set(k, Promise.resolve(loaders[k]?.()).then((v) => v || []).catch(() => []));
      return [k, await cache.get(k)];
    })).then((entries) => alive && setOpts(Object.fromEntries(entries)));
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return opts;
}

/** Call after creating/deleting records so pickers refresh. */
export const invalidateOptions = (...kinds) => (kinds.length ? kinds : [...cache.keys()]).forEach((k) => cache.delete(k));
