import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Upload, Wallet, Receipt, PiggyBank, Gauge, AlertTriangle, Trash2, Paperclip, Download } from 'lucide-react';
import { useApi, useDebounce, useListState } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, download, errorMessage } from '../lib/api';
import { money, pct, shortDate, humanize, monthLabel } from '../lib/format';
import { EXPENSE_CATEGORIES } from '../lib/constants';
import { PageHeader, Button, Card, CardHeader, Badge, Select, SearchInput, Input, ErrorState, StatCard, Progress, IconButton, useConfirm, PageSkeleton, budgetTone, EmptyState } from '../components/ui';
import { DataTable, Pagination, FilterBar } from '../components/data/DataTable';
import { BarsChart, DonutChart, TrendChart } from '../components/charts/Charts';
import { ExpenseFormModal } from '../components/forms/entityForms';
import { ExportMenu } from '../components/io/ExportMenu';
import { ImportWizard } from '../components/io/ImportWizard';
import { t as $t } from '../i18n';


export default function Budget() {
  const { can } = useAuth();
  const toast = useToast();
  const o = useOptions(['campaigns', 'clients']);
  const [clientId, setClientId] = useState('');
  const { data: sum, loading: sl, error: se, reload: reloadSum } = useApi('/budget/summary', { clientId });
  const [s, set] = useListState({ campaignId: '', category: '', from: '', to: '', sortBy: 'date', sortDir: 'desc', pageSize: 15 });
  const search = useDebounce(s.search);
  const { data, loading, error, reload } = useApi('/budget/expenses', { ...s, search, clientId });
  const [modal, setModal] = useState(null);
  const [importing, setImporting] = useState(false);
  const [confirm, dialog] = useConfirm();
  const refresh = () => { reload(); reloadSum(); };

  if (sl && !sum) return <PageSkeleton />;
  if (se) return <ErrorState message={se} onRetry={reloadSum} />;
  const t = sum.totals;
  const uploadReceipt = async (e, file) => {
    const fd = new FormData();
    fd.append('receipt', file);
    try { await api.post(`/budget/expenses/${e.id}/receipt`, fd); toast.success($t("Receipt attached")); reload(); } catch (err) { toast.error($t("Upload failed"), errorMessage(err)); }
  };

  return (
    <div className="animate-fade space-y-5">
      <PageHeader title={$t("Budget & Expenses")} subtitle={$t("Budgets, actual spending and utilisation — spending is the sum of recorded expenses.")} actions={<>
        {o.clients?.length > 0 && <Select value={clientId} onChange={(e) => setClientId(e.target.value)} options={o.clients} placeholder={$t("All clients")} className="w-44" />}
        {can('manage_budgets', 'export_reports') && <Button variant="secondary" icon={Upload} onClick={() => setImporting(true)}>{$t("Import")}</Button>}
        <ExportMenu url="/reports/budget/export" params={{ clientId }} formats={['pdf', 'xlsx', 'csv']} label={$t("Budget report")} />
        {can('manage_budgets') && <Button icon={Plus} onClick={() => setModal({})}>{$t("Record expense")}</Button>}
      </>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard label={$t("Total budget")} value={money(t.budget)} icon={Wallet} hint={$t('{n} campaigns', { n: t.campaigns })} />
        <StatCard label={$t("Total spent")} value={money(t.spent)} icon={Receipt} tone="amber" />
        <StatCard label={$t("Remaining balance")} value={money(t.remaining)} icon={PiggyBank} tone={t.remaining < 0 ? 'rose' : 'emerald'} />
        <StatCard label={$t("Utilisation")} value={pct(t.utilization)} icon={Gauge} tone={t.utilization >= sum.threshold ? 'amber' : 'brand'} hint={$t('Warning at {n}%', { n: sum.threshold })} />
      </div>
      {sum.warnings.length > 0 && (
        <Card className="border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/5">
          <CardHeader icon={AlertTriangle} title={$t('{n} budget warnings', { n: sum.warnings.length })} subtitle={$t('Campaigns at or above {n}% of budget', { n: sum.threshold })} />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sum.warnings.map((w) => (
              <Link key={w.id} to={`/campaigns/${w.id}?tab=budget`} className="rounded-xl bg-surface border border-line p-3 hover:shadow-pop transition">
                <div className="flex justify-between gap-2"><span className="font-semibold text-[13.5px] truncate">{w.name}</span><Badge tone={budgetTone(w.budgetState)}>{w.budgetState === 'over' ? $t("Over budget") : $t("Warning")}</Badge></div>
                <div className="text-[12px] text-ink-3 mt-1 mb-2">{money(w.spent)}{' '}{$t("of")}{' '}{money(w.budget)} · {w.remaining < 0 ? $t('{n} over', { n: money(-w.remaining) }) : $t('{n} left', { n: money(w.remaining) })}</div>
                <Progress value={w.utilization} tone={budgetTone(w.budgetState)} showLabel />
              </Link>
            ))}
          </div>
        </Card>
      )}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2"><CardHeader title={$t("Campaign budget comparison")} subtitle={$t("Budget vs spent")} /><BarsChart data={sum.campaigns.slice(0, 10)} xKey="name" format="money" series={[{ key: 'budget', label: $t("Budget") }, { key: 'spent', label: $t("Spent") }]} height={280} /></Card>
        <Card><CardHeader title={$t("Expense breakdown")} subtitle={$t("By category")} /><DonutChart height={170} data={sum.byCategory.map((c) => ({ name: c.category, value: Math.round(c.amount) }))} centerValue={money(t.spent, { compact: true })} centerLabel={$t("spent")} /></Card>
      </div>
      <Card><CardHeader title={$t("Monthly spending")} /><TrendChart data={sum.monthly} xKey="month" xFormatter={monthLabel} format="money" series={[{ key: 'amount', label: $t("Spending") }]} height={220} /></Card>
      <Card padded={false}>
        <div className="p-5 pb-0"><CardHeader className="mb-0" title={$t("Campaign budgets")} /></div>
        <DataTable rows={sum.campaigns} empty={{ icon: Wallet, title: $t("No campaigns with budgets") }} columns={[
          { key: 'name', header: $t("Campaign"), render: (c) => <Link to={`/campaigns/${c.id}?tab=budget`} className="font-semibold hover:text-brand">{c.name}</Link> },
          { key: 'client', header: $t("Client"), hide: 'md', render: (c) => c.client?.name ?? '—' },
          { key: 'budget', header: $t("Budget"), align: 'right', render: (c) => money(c.budget) },
          { key: 'spent', header: $t("Spent"), align: 'right', render: (c) => money(c.spent) },
          { key: 'remaining', header: $t("Remaining"), align: 'right', hide: 'sm', render: (c) => <span className={c.remaining < 0 ? 'text-rose-500 font-semibold' : ''}>{money(c.remaining)}</span> },
          { key: 'utilization', header: $t("Utilisation"), render: (c) => <Progress value={c.utilization} tone={budgetTone(c.budgetState)} showLabel className="w-32" /> },
        ]} />
      </Card>
      <Card padded={false}>
        <div className="p-5 pb-0"><CardHeader className="mb-0" icon={Receipt} title={$t("Expenses")} subtitle={data ? $t('{n} expenses · {total} matching filters', { n: data.total, total: money(data.filteredTotal) }) : ''} action={<ExportMenu url="/io/export/expenses" size="sm" />} /></div>
        <FilterBar>
          <SearchInput value={s.search} onChange={(v) => set({ search: v })} placeholder={$t("Vendor, description, campaign…")} className="flex-1 min-w-[200px]" />
          <Select value={s.campaignId} onChange={(e) => set({ campaignId: e.target.value })} options={o.campaigns ?? []} placeholder={$t("All campaigns")} />
          <Select value={s.category} onChange={(e) => set({ category: e.target.value })} options={EXPENSE_CATEGORIES} placeholder={$t("All categories")} />
          <Input type="date" value={s.from} onChange={(e) => set({ from: e.target.value })} aria-label={$t("From date")} className="!w-40" />
          <Input type="date" value={s.to} onChange={(e) => set({ to: e.target.value })} aria-label={$t("To date")} className="!w-40" />
        </FilterBar>
        {error ? <ErrorState message={error} onRetry={reload} /> : (
          <DataTable rows={data?.items} loading={loading} sort={s} onSort={(sortBy, sortDir) => set({ sortBy, sortDir })} onRowClick={can('manage_budgets') ? setModal : undefined} empty={{ icon: Receipt, title: $t("No expenses match"), description: $t("Record an expense or adjust the filters.") }} columns={[
            { key: 'date', header: $t("Date"), sortable: true, render: (e) => shortDate(e.date) },
            { key: 'campaign', header: $t("Campaign"), render: (e) => <span className="font-semibold">{e.campaign.name}</span> },
            { key: 'category', header: $t("Category"), sortable: true, hide: 'md', render: (e) => <Badge tone="slate" dot={false}>{humanize(e.category)}</Badge> },
            { key: 'vendor', header: $t("Vendor"), hide: 'lg', render: (e) => e.vendor ?? '—' },
            { key: 'description', header: $t("Description"), hide: 'xl', render: (e) => <span className="text-ink-2">{e.description ?? '—'}</span> },
            { key: 'amount', header: $t("Amount"), sortable: true, align: 'right', render: (e) => <b>{money(e.amount)}</b> },
            { key: 'x', header: '', render: (e) => (
              <div className="flex justify-end gap-0.5" onClick={(ev) => ev.stopPropagation()}>
                {e.hasReceipt ? <IconButton size="sm" icon={Download} label={$t("Download receipt")} onClick={() => download(`/budget/expenses/${e.id}/receipt`)} /> : can('manage_budgets') && <label className="grid place-items-center size-8 rounded-xl text-ink-3 hover:bg-surface-3 cursor-pointer" title={$t("Attach receipt")}><Paperclip className="size-4" /><input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="hidden" onChange={(ev) => ev.target.files[0] && uploadReceipt(e, ev.target.files[0])} /></label>}
                {can('manage_budgets') && <IconButton size="sm" icon={Trash2} label={$t("Delete expense")} onClick={() => confirm({ title: $t("Delete expense?"), description: `${money(e.amount)} on “${e.campaign.name}” (${shortDate(e.date)}) will be deleted. Budget totals will update.`, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/budget/expenses/${e.id}`); toast.success($t("Expense deleted")); refresh(); } catch (err) { toast.error($t("Failed"), errorMessage(err)); } } })} />}
              </div>
            ) },
          ]} />
        )}
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page })} />}
      </Card>
      <ExpenseFormModal open={!!modal} record={modal?.id ? modal : null} onClose={() => setModal(null)} onSaved={refresh} />
      <ImportWizard entity="expenses" label={$t("expenses")} open={importing} onClose={() => setImporting(false)} onImported={refresh} />
      {dialog}
    </div>
  );
}

export { EmptyState };
