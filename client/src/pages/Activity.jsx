import { History } from 'lucide-react';
import { useApi, useDebounce, useListState } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { dateTime, humanize, ago } from '../lib/format';
import { PageHeader, Card, Badge, Avatar, Select, SearchInput, Input, ErrorState } from '../components/ui';
import { DataTable, Pagination, FilterBar } from '../components/data/DataTable';
import { t as $t } from '../i18n';


const tone = (a) => (/deleted|failed|error|deactivated/.test(a) ? 'rose' : /created|connected|login$|activated/.test(a) ? 'emerald' : /permission|budget|integration|import|export/.test(a) ? 'amber' : 'slate');

export default function Activity() {
  const [s, set] = useListState({ userId: '', entityType: '', action: '', from: '', to: '', pageSize: 25 });
  const search = useDebounce(s.search);
  const o = useOptions(['users']);
  const { data, loading, error, reload } = useApi('/activity', { ...s, search });
  return (
    <div className="animate-fade">
      <PageHeader title={$t("Activity Logs")} subtitle={$t("An append-only audit trail of sign-ins, changes, permissions, imports, exports and integrations.")} />
      <Card padded={false}>
        <FilterBar>
          <SearchInput value={s.search} onChange={(v) => set({ search: v })} placeholder={$t("Search descriptions or people…")} className="flex-1 min-w-[220px]" />
          <Select value={s.userId} onChange={(e) => set({ userId: e.target.value })} options={o.users ?? []} placeholder={$t("All users")} />
          <Select value={s.entityType} onChange={(e) => set({ entityType: e.target.value })} options={(data?.facets.entityTypes ?? []).map((v) => ({ value: v, label: humanize(v) }))} placeholder={$t("All entities")} />
          <Select value={s.action} onChange={(e) => set({ action: e.target.value })} options={(data?.facets.actions ?? []).map((v) => ({ value: v, label: humanize(v) }))} placeholder={$t("All actions")} />
          <Input type="date" value={s.from} onChange={(e) => set({ from: e.target.value })} className="!w-40" aria-label={$t("From")} />
          <Input type="date" value={s.to} onChange={(e) => set({ to: e.target.value })} className="!w-40" aria-label={$t("To")} />
        </FilterBar>
        {error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.items} loading={loading} empty={{ icon: History, title: $t("No activity matches") }} columns={[
            { key: 'createdAt', header: $t("When"), render: (a) => <div className="whitespace-nowrap"><div className="text-[13px]">{dateTime(a.createdAt)}</div><div className="text-[11.5px] text-ink-3">{ago(a.createdAt)}</div></div> },
            { key: 'user', header: $t("User"), render: (a) => (a.user ? <span className="flex items-center gap-2"><Avatar user={a.user} size={24} /><span className="font-medium">{a.user.fullName}</span></span> : <span className="text-ink-3">{$t("System / unknown")}</span>) },
            { key: 'action', header: $t("Action"), render: (a) => <Badge tone={tone(a.action)}>{humanize(a.action)}</Badge> },
            { key: 'entity', header: $t("Entity"), hide: 'md', render: (a) => <span className="text-ink-2 text-[12.5px]">{humanize(a.entityType)}{a.entityId ? ` #${a.entityId}` : ''}</span> },
            { key: 'description', header: $t("Description"), render: (a) => <span className="text-ink-2">{a.description}</span> },
            { key: 'ip', header: $t("IP"), hide: 'xl', render: (a) => <span className="font-mono text-[11.5px] text-ink-3">{a.ip ?? '—'}</span> },
          ]} />
        )}
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page })} />}
      </Card>
    </div>
  );
}
