import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Pencil, ShieldCheck, Mail, Phone, Briefcase, CalendarDays, Lock, Megaphone, ListChecks, AlertTriangle, Gauge, Save } from 'lucide-react';
import clsx from 'clsx';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { date, shortDate, ago, humanize } from '../lib/format';
import { Card, CardHeader, Badge, Avatar, Button, PageSkeleton, ErrorState, EmptyState, StatCard, Progress, Toggle } from '../components/ui';
import { EmployeeFormModal } from '../components/forms/entityForms';
import { t as $t, getLang } from '../i18n';


function PermissionsEditor({ u, onSaved }) {
  const { user: me } = useAuth();
  const toast = useToast();
  const { data: catalog } = useApi('/users/permissions');
  const [perms, setPerms] = useState(new Set(u.permissions));
  const [busy, setBusy] = useState(false);
  useEffect(() => setPerms(new Set(u.permissions)), [u.permissions]);
  if (!catalog) return null;
  const isAdminTarget = u.role.key === 'ADMIN';
  const self = u.id === me.id;
  const locked = (k) => isAdminTarget || self || (me.role !== 'ADMIN' && (catalog.adminOnly.includes(k) || !me.permissions.includes(k)));
  const defaults = new Set(catalog.roleDefaults[u.role.key] ?? []);
  const groups = [...new Set(catalog.permissions.map((p) => p.group))];
  const dirty = [...perms].sort().join() !== [...u.permissions].sort().join();
  const save = async () => {
    setBusy(true);
    try { await api.put(`/users/${u.id}/permissions`, { permissions: [...perms] }); toast.success($t("Permissions updated"), $t("Changes apply on their next request.")); onSaved(); }
    catch (e) { toast.error($t("Could not update permissions"), errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card>
      <CardHeader icon={ShieldCheck} title={$t("Permissions")} subtitle={isAdminTarget ? $t("Administrators always have every permission.") : self ? $t("You cannot change your own permissions.") : $t('Role defaults for {role} are marked. Employees are read-only unless granted more.', { role: humanize(u.role.key) })}
        action={!isAdminTarget && !self && <Button size="sm" icon={Save} disabled={!dirty} loading={busy} onClick={save}>{$t("Save changes")}</Button>} />
      <div className="grid gap-5 md:grid-cols-2">
        {groups.map((g) => (
          <div key={g}>
            <div className="eyebrow mb-2">{$t(g)}</div>
            <div className="space-y-2.5">
              {catalog.permissions.filter((p) => p.group === g).map((p) => (
                <div key={p.key} className="flex items-center justify-between gap-3">
                  <Toggle checked={perms.has(p.key)} disabled={locked(p.key)} onChange={(v) => setPerms((s) => { const n = new Set(s); v ? n.add(p.key) : n.delete(p.key); return n; })} label={p.name} description={getLang() === 'ar' ? undefined : p.key} />
                  <span className="flex items-center gap-1.5 shrink-0">
                    {defaults.has(p.key) && <span className="text-[10.5px] font-bold uppercase text-ink-3">{$t("default")}</span>}
                    {locked(p.key) && !isAdminTarget && !self && <Lock className="size-3.5 text-ink-3" />}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function EmployeeDetail() {
  const { id } = useParams();
  const { can } = useAuth();
  const { data: u, loading, error, reload } = useApi(`/users/${id}`);
  const [editing, setEditing] = useState(false);
  if (loading && !u) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const w = u.workload;
  const load = Math.min(100, w.score * 5);
  return (
    <div className="animate-fade space-y-5">
      <Card>
        <div className="flex flex-col md:flex-row md:items-center gap-5">
          <Avatar user={u} size={72} />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-extrabold tracking-tight">{u.fullName}</h1><Badge tone="brand" dot={false}>{humanize(u.role.key)}</Badge><Badge tone={u.isActive ? 'emerald' : 'slate'}>{u.isActive ? $t("Active") : $t("Inactive")}</Badge></div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
              <span className="inline-flex items-center gap-1.5"><Briefcase className="size-4 text-ink-3" />{u.jobTitle ?? '—'}{u.department && ` · ${u.department}`}</span>
              <span className="inline-flex items-center gap-1.5"><Mail className="size-4 text-ink-3" />{u.email}</span>
              {u.phone && <span className="inline-flex items-center gap-1.5"><Phone className="size-4 text-ink-3" />{u.phone}</span>}
              <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4 text-ink-3" />{$t("Joined")}{' '}{date(u.joinedAt)}</span>
              <span className="text-ink-3">@{u.username}{' '}{$t("· last login")}{' '}{u.lastLoginAt ? ago(u.lastLoginAt) : 'never'}</span>
            </div>
            {u.teams.length > 0 && <div className="mt-2 flex gap-1.5">{u.teams.map((t) => <Badge key={t.id} tone="teal" dot={false}>{t.name}</Badge>)}</div>}
          </div>
          {can('manage_employees') && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>{$t("Edit account")}</Button>}
        </div>
      </Card>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard label={$t("Active campaigns")} value={w.activeCampaigns} icon={Megaphone} />
        <StatCard label={$t("Open tasks")} value={w.openTasks} icon={ListChecks} tone="sky" />
        <StatCard label={$t("Overdue tasks")} value={w.overdueTasks} icon={AlertTriangle} tone={w.overdueTasks ? 'rose' : 'emerald'} />
        <div className="card p-4"><div className="flex items-center justify-between text-[12.5px] font-semibold text-ink-3"><span>{$t("Workload")}</span><Gauge className="size-4" /></div><div className="mt-2 text-[20px] font-extrabold">{load > 75 ? $t('High load') : load > 40 ? $t('Balanced') : $t('Light load')}</div><Progress className="mt-2" value={load} tone={load > 75 ? 'rose' : load > 40 ? 'amber' : 'emerald'} /><div className="text-[11px] text-ink-3 mt-1">{$t("open + 2× overdue + 3× active campaigns")}</div></div>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card padded={false}>
          <div className="p-5 pb-2"><CardHeader className="mb-0" title={$t("Assigned campaigns")} /></div>
          {!u.campaigns.length ? <EmptyState compact title={$t("No campaigns assigned")} /> : <div className="divide-y divide-line">{u.campaigns.map((c) => (
            <Link key={c.id} to={`/campaigns/${c.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2"><div className="flex-1 min-w-0"><div className="font-semibold truncate">{c.name}</div><div className="text-[12px] text-ink-3">{c.client?.name ?? $t("Internal")}{' '}{$t("· ends")}{' '}{shortDate(c.endDate)}</div></div><Progress value={c.progress} className="w-24 hidden sm:flex" showLabel /><Badge value={c.status} /></Link>
          ))}</div>}
        </Card>
        <Card padded={false}>
          <div className="p-5 pb-2"><CardHeader className="mb-0" title={$t("Open tasks")} action={<Link to={`/tasks?assigneeId=${u.id}`} className="text-[12.5px] font-semibold text-brand">{$t("Task board")}</Link>} /></div>
          {!u.tasks.length ? <EmptyState compact title={$t("No open tasks")} /> : <div className="divide-y divide-line">{u.tasks.map((t) => (
            <Link key={t.id} to={`/tasks?open=${t.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2"><div className="flex-1 min-w-0"><div className="font-semibold truncate">{t.title}</div><div className="text-[12px] text-ink-3">{t.campaign?.name ?? '—'}</div></div><Badge value={t.priority} /><span className={clsx('text-[12px] w-14 text-end', t.dueDate && new Date(t.dueDate) < new Date() ? 'text-rose-500 font-semibold' : 'text-ink-3')}>{shortDate(t.dueDate)}</span></Link>
          ))}</div>}
        </Card>
      </div>
      {can('manage_employees') && <PermissionsEditor u={u} onSaved={reload} />}
      <EmployeeFormModal open={editing} record={u} onClose={() => setEditing(false)} onSaved={reload} />
    </div>
  );
}
