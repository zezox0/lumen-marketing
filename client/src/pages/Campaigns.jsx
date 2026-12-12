import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, LayoutGrid, List, MoreHorizontal, Pencil, Copy, Trash2, Upload, Megaphone, Calendar, Eye, Receipt } from 'lucide-react';
import { useApi, useDebounce, useListState } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { money, shortDate, humanize, daysUntil } from '../lib/format';
import { CAMPAIGN_STATUSES, CAMPAIGN_TYPES, PLATFORMS } from '../lib/constants';
import { PageHeader, Button, Card, Badge, Progress, AvatarStack, Select, SearchInput, Segmented, Menu, IconButton, useConfirm, ErrorState, SkeletonCards, EmptyState, budgetTone } from '../components/ui';
import { DataTable, Pagination, FilterBar } from '../components/data/DataTable';
import { CampaignFormModal, ExpenseFormModal } from '../components/forms/entityForms';
import { ExportMenu } from '../components/io/ExportMenu';
import { ImportWizard } from '../components/io/ImportWizard';
import { t as $t } from '../i18n';


export function useCampaignActions(reload) {
  const toast = useToast();
  const nav = useNavigate();
  const [confirm, dialog] = useConfirm();
  const duplicate = async (c) => {
    try { const { data } = await api.post(`/campaigns/${c.id}/duplicate`); toast.success($t("Campaign duplicated"), data.name); nav(`/campaigns/${data.id}`); }
    catch (e) { toast.error($t("Could not duplicate"), errorMessage(e)); }
  };
  const remove = (c, after) => confirm({
    title: $t("Delete campaign?"),
    description: `“${c.name}” and its tasks, expenses, metrics and attachments will be permanently deleted. This cannot be undone.`,
    confirmLabel: $t("Delete campaign"),
    onConfirm: async () => {
      try { await api.delete(`/campaigns/${c.id}`); toast.success($t("Campaign deleted")); after ? after() : reload?.(); }
      catch (e) { toast.error($t("Could not delete"), errorMessage(e)); }
    },
  });
  return { duplicate, remove, dialog };
}

function CampaignCard({ c, actions }) {
  const days = daysUntil(c.endDate);
  return (
    <div className="card p-4 flex flex-col hover:shadow-pop hover:-translate-y-0.5 transition-all group">
      <div className="flex items-start justify-between gap-2">
        <Link to={`/campaigns/${c.id}`} className="min-w-0">
          <div className="text-[11.5px] text-ink-3 font-semibold truncate">{c.client?.name ?? $t("Internal")} · {humanize(c.type)}</div>
          <h3 className="mt-0.5 font-bold text-[15px] text-ink leading-snug group-hover:text-brand line-clamp-2">{c.name}</h3>
        </Link>
        {actions}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5"><Badge value={c.status} /><Badge tone="slate" dot={false}>{humanize(c.platform)}</Badge>{c.budgetState && c.budgetState !== 'ok' && <Badge tone={budgetTone(c.budgetState)}>{c.budgetState === 'over' ? $t("Over budget") : $t("Budget warning")}</Badge>}</div>
      <div className="mt-4"><div className="flex justify-between text-[12px] text-ink-3 mb-1"><span>{$t("Progress")}</span><span className="font-semibold text-ink-2">{c.progress}%</span></div><Progress value={c.progress} /></div>
      {!c.budgetHidden && (
        <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
          <div className="rounded-lg bg-surface-2 px-2.5 py-2"><div className="text-ink-3">{$t("Budget")}</div><div className="font-bold text-ink tabular-nums">{money(c.budget)}</div></div>
          <div className="rounded-lg bg-surface-2 px-2.5 py-2"><div className="text-ink-3">{$t("Spent")}</div><div className="font-bold text-ink tabular-nums">{money(c.spent)}</div></div>
        </div>
      )}
      <div className="mt-auto pt-4 flex items-center justify-between">
        <AvatarStack users={c.assignees ?? []} />
        <span className="text-[12px] text-ink-3 inline-flex items-center gap-1"><Calendar className="size-3.5" />{c.endDate ? (days >= 0 && ['ACTIVE', 'PLANNED'].includes(c.status) ? $t('{n}d left', { n: days }) : shortDate(c.endDate)) : $t("No end date")}</span>
      </div>
    </div>
  );
}

export default function Campaigns() {
  const { can } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState(() => localStorage.getItem('campaigns.view') ?? 'grid');
  const [s, set] = useListState({ status: params.get('status') ?? '', type: '', platform: '', clientId: '', sortBy: 'updatedAt', sortDir: 'desc' });
  const [modal, setModal] = useState(params.get('new') ? {} : null);
  const [importing, setImporting] = useState(false);
  const [expenseFor, setExpenseFor] = useState(null); // quick “record expense” straight from the list
  const search = useDebounce(s.search);
  const o = useOptions(['clients']);
  const { data, loading, error, reload } = useApi('/campaigns', { ...s, search });
  const { duplicate, remove, dialog } = useCampaignActions(reload);
  useEffect(() => { localStorage.setItem('campaigns.view', view); }, [view]);
  useEffect(() => { if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const actions = (c) => (
    <Menu trigger={<IconButton icon={MoreHorizontal} label={$t("Campaign actions")} size="sm" />} items={[
      { label: $t("Open"), icon: Eye, onClick: () => nav(`/campaigns/${c.id}`) },
      { label: $t("Record expense"), icon: Receipt, onClick: () => setExpenseFor(c), hidden: !can('manage_budgets') },
      { label: $t("Edit"), icon: Pencil, onClick: () => setModal(c), hidden: !can('edit_campaigns') },
      { label: $t("Duplicate"), icon: Copy, onClick: () => duplicate(c), hidden: !can('create_campaigns') },
      { divider: true, hidden: !can('delete_campaigns') },
      { label: $t("Delete"), icon: Trash2, danger: true, onClick: () => remove(c), hidden: !can('delete_campaigns') },
    ]} />
  );

  const columns = [
    { key: 'name', header: $t("Campaign"), sortable: true, render: (c) => <div className="min-w-[200px]"><Link to={`/campaigns/${c.id}`} className="font-semibold text-ink hover:text-brand">{c.name}</Link><div className="text-[12px] text-ink-3">{c.client?.name ?? $t("Internal")} · {humanize(c.type)}</div></div> },
    { key: 'status', header: $t("Status"), sortable: true, render: (c) => <Badge value={c.status} /> },
    { key: 'platform', header: $t("Platform"), hide: 'lg', render: (c) => humanize(c.platform) },
    { key: 'startDate', header: $t("Dates"), sortable: true, hide: 'md', render: (c) => <span className="text-ink-2 whitespace-nowrap">{shortDate(c.startDate)} – {shortDate(c.endDate)}</span> },
    { key: 'budget', header: $t("Budget / spent"), sortable: true, align: 'right', hide: 'md', render: (c) => (c.budgetHidden ? '—' : <div><div className="font-semibold">{money(c.budget)}</div><div className={`text-[12px] ${c.budgetState === 'over' ? 'text-rose-500' : 'text-ink-3'}`}>{money(c.spent)}{' '}{$t("spent")}</div></div>) },
    { key: 'progress', header: $t("Progress"), sortable: true, hide: 'sm', render: (c) => <Progress value={c.progress} showLabel className="w-28" /> },
    { key: 'team', header: $t("Team"), hide: 'xl', render: (c) => <AvatarStack users={c.assignees ?? []} size={24} /> },
    { key: 'actions', header: '', render: actions, className: 'w-10' },
  ];

  return (
    <div className="animate-fade">
      <PageHeader
        title={$t("Campaigns")}
        subtitle={$t("Plan, run and track every campaign across clients and platforms.")}
        actions={<>
          {can('create_campaigns', 'export_reports') && <Button variant="secondary" icon={Upload} onClick={() => setImporting(true)}>{$t("Import")}</Button>}
          <ExportMenu url="/io/export/campaigns" params={{ status: s.status, type: s.type, platform: s.platform, clientId: s.clientId, search }} />
          {can('create_campaigns') && <Button icon={Plus} onClick={() => setModal({})}>{$t("New campaign")}</Button>}
        </>}
      />
      <Card padded={false}>
        <FilterBar right={<Segmented value={view} onChange={setView} size="sm" options={[{ value: 'grid', label: $t("Grid"), icon: LayoutGrid }, { value: 'table', label: $t("Table"), icon: List }]} />}>
          <SearchInput value={s.search} onChange={(v) => set({ search: v })} placeholder={$t("Search campaigns or clients…")} className="flex-1 min-w-[220px]" />
          <Select value={s.status} onChange={(e) => set({ status: e.target.value })} options={CAMPAIGN_STATUSES} placeholder={$t("All statuses")} />
          <Select value={s.type} onChange={(e) => set({ type: e.target.value })} options={CAMPAIGN_TYPES} placeholder={$t("All types")} />
          <Select value={s.platform} onChange={(e) => set({ platform: e.target.value })} options={PLATFORMS} placeholder={$t("All platforms")} />
          {o.clients?.length > 0 && <Select value={s.clientId} onChange={(e) => set({ clientId: e.target.value })} options={o.clients} placeholder={$t("All clients")} />}
          <Select value={`${s.sortBy}:${s.sortDir}`} onChange={(e) => { const [sortBy, sortDir] = e.target.value.split(':'); set({ sortBy, sortDir }); }} options={[
            { value: 'updatedAt:desc', label: $t("Recently updated") }, { value: 'startDate:desc', label: $t("Newest start") }, { value: 'endDate:asc', label: $t("Ending soonest") },
            { value: 'budget:desc', label: $t("Highest budget") }, { value: 'progress:desc', label: $t("Most progress") }, { value: 'name:asc', label: $t("Name A–Z") },
          ]} />
        </FilterBar>
        {error ? <ErrorState message={error} onRetry={reload} /> : view === 'grid' ? (
          <div className="p-4">
            {loading && !data ? <SkeletonCards count={8} h="h-64" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" /> : !data?.items.length ? (
              <EmptyState icon={Megaphone} title={$t("No campaigns found")} description={s.search || s.status ? $t("Try adjusting your filters.") : $t("Create your first campaign to get started.")} action={can('create_campaigns') && <Button icon={Plus} onClick={() => setModal({})}>{$t("New campaign")}</Button>} />
            ) : (
              <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>{data.items.map((c) => <CampaignCard key={c.id} c={c} actions={actions(c)} />)}</div>
            )}
          </div>
        ) : (
          <DataTable columns={columns} rows={data?.items} loading={loading} sort={s} onSort={(sortBy, sortDir) => set({ sortBy, sortDir })} empty={{ icon: Megaphone, title: $t("No campaigns found") }} />
        )}
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page })} />}
      </Card>
      <CampaignFormModal open={!!modal} record={modal?.id ? modal : null} onClose={() => setModal(null)} onSaved={(c) => (modal?.id ? reload() : nav(`/campaigns/${c.id}`))} />
      <ExpenseFormModal open={!!expenseFor} campaignId={expenseFor?.id} onClose={() => setExpenseFor(null)} onSaved={reload} showBudgetLink />
      <ImportWizard entity="campaigns" label={$t("campaigns")} open={importing} onClose={() => setImporting(false)} onImported={reload} />
      {dialog}
    </div>
  );
}
