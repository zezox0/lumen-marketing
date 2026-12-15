import { useState } from 'react';
import { Building2, Users, Megaphone, Wallet, Activity, Ban, RotateCcw, Crown, Globe2 } from 'lucide-react';
import { useApi, useDebounce } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { ago, date, number, shortDate } from '../lib/format';
import { PageHeader, Card, CardHeader, StatCard, Badge, Button, SearchInput, ErrorState, SkeletonCards, useConfirm } from '../components/ui';
import { DataTable } from '../components/data/DataTable';
import { BarsChart } from '../components/charts/Charts';
import { t as $t } from '../i18n';

/**
 * Platform admin: every company on Lumen. TEMPORARY — kept for the graduation demo.
 * Remove with server/src/modules/platform and the route + sidebar link.
 */
export default function Platform() {
  const { user } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const q = useDebounce(search);
  const overview = useApi('/platform/overview');
  const companies = useApi('/platform/companies', { search: q });
  const [confirm, dialog] = useConfirm();

  const setStatus = (c, status) => confirm({
    title: status === 'SUSPENDED' ? $t('Suspend {name}?', { name: c.name }) : $t('Reactivate {name}?', { name: c.name }),
    description: status === 'SUSPENDED' ? $t('Everyone in this company is signed out at once and cannot sign in until you reactivate it. Their data is kept.') : $t('People in this company can sign in again.'),
    confirmLabel: status === 'SUSPENDED' ? $t('Suspend') : $t('Reactivate'),
    danger: status === 'SUSPENDED',
    onConfirm: async () => {
      try { await api.patch(`/platform/companies/${c.id}`, { status }); toast.success(status === 'SUSPENDED' ? $t('Company suspended') : $t('Company reactivated'), c.name); companies.reload(); overview.reload(); } catch (e) { toast.error($t('Failed'), errorMessage(e)); }
    },
  });

  const o = overview.data;
  return (
    <div className="animate-fade space-y-4">
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5"><Globe2 className="size-3.5" />{$t('Lumen platform')}</span>} title={$t('Platform admin')} subtitle={$t('Every company on Lumen. Each one only ever sees its own data; this page is the only place they appear together.')} />

      {overview.error ? <ErrorState message={overview.error} onRetry={overview.reload} /> : !o ? <SkeletonCards count={4} /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={$t('Companies')} value={number(o.companies)} icon={Building2} hint={o.byStatus?.SUSPENDED ? $t('{n} suspended', { n: o.byStatus.SUSPENDED }) : $t('All active')} />
          <StatCard label={$t('Active users')} value={number(o.activeUsers)} icon={Users} tone="teal" hint={$t('{n} signed in this week', { n: o.activeLast7Days })} />
          <StatCard label={$t('Campaigns')} value={number(o.campaigns)} icon={Megaphone} tone="amber" hint={$t('across all companies')} />
          <StatCard label={$t('Budget managed')} value={number(o.totalBudget, { compact: true })} icon={Wallet} tone="emerald" hint={$t('sum of campaign budgets (mixed currencies)')} />
        </div>
      )}

      {o && (
        <Card>
          <CardHeader icon={Activity} title={$t('New companies, last 30 days')} subtitle={$t('Owners who confirmed their email')} />
          <BarsChart data={o.signups.map((d, i) => ({ ...d, label: i % 5 === 4 || i === 0 ? shortDate(d.date) : '' }))} xKey="label" series={[{ key: 'companies', label: $t('Companies') }]} height={200} />
        </Card>
      )}

      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-line">
          <div className="font-bold">{$t('Companies')}</div>
          <SearchInput value={search} onChange={setSearch} placeholder={$t('Search companies…')} className="w-full sm:w-72" />
        </div>
        {companies.error ? <ErrorState message={companies.error} onRetry={companies.reload} /> : (
          <DataTable rows={companies.data?.items} loading={companies.loading} empty={{ icon: Building2, title: $t('No companies found') }} columns={[
            { key: 'name', header: $t('Company'), render: (c) => (
              <div className="flex items-center gap-3">
                <span className="grid place-items-center size-9 rounded-xl bg-brand-soft text-brand font-extrabold">{c.name.slice(0, 1).toUpperCase()}</span>
                <div><div className="font-semibold flex items-center gap-1.5">{c.name}{c.id === user.companyId && <Badge tone="brand" dot={false}>{$t('Yours')}</Badge>}</div><div className="text-[12px] text-ink-3">{$t('since')} {date(c.createdAt)}</div></div>
              </div>
            ) },
            { key: 'owner', header: $t('Company owner'), hide: 'md', render: (c) => (c.owner ? <div className="text-[13px]"><div className="font-medium flex items-center gap-1"><Crown className="size-3 text-amber-500" />{c.owner.fullName}</div><div className="text-[12px] text-ink-3" dir="ltr">{c.owner.email}</div></div> : '—') },
            { key: 'users', header: $t('People'), align: 'right', render: (c) => number(c._count.users) },
            { key: 'campaigns', header: $t('Campaigns'), align: 'right', hide: 'sm', render: (c) => number(c._count.campaigns) },
            { key: 'clients', header: $t('Clients'), align: 'right', hide: 'lg', render: (c) => number(c._count.clients) },
            { key: 'last', header: $t('Last activity'), hide: 'lg', render: (c) => <span className="text-[12.5px] text-ink-3">{c.lastActivityAt ? ago(c.lastActivityAt) : $t('Never')}</span> },
            { key: 'status', header: $t('Status'), render: (c) => <Badge tone={c.status === 'ACTIVE' ? 'emerald' : 'rose'}>{$t(c.status === 'ACTIVE' ? 'Active' : 'Suspended')}</Badge> },
            { key: 'x', header: '', className: 'w-32', render: (c) => (c.id === user.companyId ? null : c.status === 'ACTIVE'
              ? <Button size="xs" variant="danger-ghost" icon={Ban} onClick={() => setStatus(c, 'SUSPENDED')}>{$t('Suspend')}</Button>
              : <Button size="xs" variant="soft" icon={RotateCcw} onClick={() => setStatus(c, 'ACTIVE')}>{$t('Reactivate')}</Button>) },
          ]} />
        )}
      </Card>
      {dialog}
    </div>
  );
}
