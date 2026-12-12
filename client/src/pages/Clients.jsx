import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Upload, Building2, Globe, Mail } from 'lucide-react';
import { useApi, useDebounce, useListState } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { money, date, initials } from '../lib/format';
import { CLIENT_STATUSES } from '../lib/constants';
import { PageHeader, Button, Card, Badge, Select, SearchInput, ErrorState, Segmented, SkeletonCards, EmptyState } from '../components/ui';
import { DataTable, Pagination, FilterBar } from '../components/data/DataTable';
import { ClientFormModal } from '../components/forms/entityForms';
import { ExportMenu } from '../components/io/ExportMenu';
import { ImportWizard } from '../components/io/ImportWizard';
import { invalidateOptions } from '../hooks/useOptions';
import { t as $t } from '../i18n';


export default function Clients() {
  const { can } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [s, set] = useListState({ status: '', sortBy: 'name', sortDir: 'asc' });
  const [view, setView] = useState('grid');
  const search = useDebounce(s.search);
  const { data, loading, error, reload } = useApi('/clients', { ...s, search });
  const [modal, setModal] = useState(params.get('new') ? {} : null);
  const [importing, setImporting] = useState(false);
  useEffect(() => { if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { reload(); invalidateOptions('clients'); };

  return (
    <div className="animate-fade">
      <PageHeader title={$t("Clients")} subtitle={$t("Every brand you work with, their campaigns and budgets.")} actions={<>
        {can('manage_clients', 'export_reports') && <Button variant="secondary" icon={Upload} onClick={() => setImporting(true)}>{$t("Import")}</Button>}
        <ExportMenu url="/io/export/clients" />
        {can('manage_clients') && <Button icon={Plus} onClick={() => setModal({})}>{$t("New client")}</Button>}
      </>} />
      <Card padded={false}>
        <FilterBar right={<Segmented size="sm" value={view} onChange={setView} options={[{ value: 'grid', label: $t("Cards") }, { value: 'table', label: $t("Table") }]} />}>
          <SearchInput value={s.search} onChange={(v) => set({ search: v })} placeholder={$t("Search clients, companies, emails…")} className="flex-1 min-w-[220px]" />
          <Select value={s.status} onChange={(e) => set({ status: e.target.value })} options={CLIENT_STATUSES} placeholder={$t("All statuses")} />
        </FilterBar>
        {error ? <ErrorState message={error} onRetry={reload} /> : view === 'grid' ? (
          <div className="p-4">
            {loading && !data ? <SkeletonCards count={6} h="h-44" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" /> : !data?.items.length ? <EmptyState icon={Building2} title={$t("No clients found")} action={can('manage_clients') && <Button icon={Plus} onClick={() => setModal({})}>{$t("New client")}</Button>} /> : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {data.items.map((c) => (
                  <Link key={c.id} to={`/clients/${c.id}`} className="card p-4 hover:shadow-pop hover:-translate-y-0.5 transition-all">
                    <div className="flex items-center gap-3">
                      <span className="grid place-items-center size-11 rounded-xl bg-gradient-to-br from-indigo-500/90 to-teal-500/90 text-white font-extrabold">{initials(c.name)}</span>
                      <div className="min-w-0 flex-1"><div className="font-bold truncate">{c.name}</div><div className="text-[12px] text-ink-3 truncate">{c.companyName ?? c.industry ?? '—'}</div></div>
                      <Badge value={c.status} />
                    </div>
                    <div className="mt-4 space-y-1 text-[12.5px] text-ink-2">
                      {c.email && <div className="flex items-center gap-2 truncate"><Mail className="size-3.5 text-ink-3" />{c.email}</div>}
                      {c.website && <div className="flex items-center gap-2 truncate"><Globe className="size-3.5 text-ink-3" />{c.website.replace(/^https?:\/\//, '')}</div>}
                    </div>
                    <div className="mt-4 pt-3 border-t border-line flex justify-between text-[12.5px]"><span className="text-ink-3">{c._count.campaigns}{' '}{$t("campaign")}{c._count.campaigns === 1 ? '' : 's'}</span>{c.totalBudget !== undefined && <span className="font-semibold">{money(c.totalBudget)}</span>}</div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : (
          <DataTable rows={data?.items} loading={loading} sort={s} onSort={(sortBy, sortDir) => set({ sortBy, sortDir })} onRowClick={(c) => nav(`/clients/${c.id}`)} columns={[
            { key: 'name', header: $t("Client"), sortable: true, render: (c) => <div><div className="font-semibold">{c.name}</div><div className="text-[12px] text-ink-3">{c.companyName}</div></div> },
            { key: 'industry', header: $t("Industry"), sortable: true, hide: 'md' },
            { key: 'email', header: $t("Email"), hide: 'lg' },
            { key: 'campaigns', header: $t("Campaigns"), align: 'right', render: (c) => c._count.campaigns },
            { key: 'totalBudget', header: $t("Total budget"), align: 'right', hide: 'sm', render: (c) => (c.totalBudget !== undefined ? money(c.totalBudget) : '—') },
            { key: 'status', header: $t("Status"), sortable: true, render: (c) => <Badge value={c.status} /> },
            { key: 'createdAt', header: $t("Since"), hide: 'xl', render: (c) => date(c.createdAt) },
          ]} />
        )}
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page })} />}
      </Card>
      <ClientFormModal open={!!modal} record={modal?.id ? modal : null} onClose={() => setModal(null)} onSaved={(c) => nav(`/clients/${c.id}`)} />
      <ImportWizard entity="clients" label={$t("clients")} open={importing} onClose={() => setImporting(false)} onImported={refresh} />
    </div>
  );
}
