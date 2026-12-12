import { useMemo, useState } from 'react';
import { FileBarChart, Printer, Save, Trash2, Eye, EyeOff, Info, BookmarkCheck } from 'lucide-react';
import clsx from 'clsx';
import { useApi } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { money, number, pct, date, humanize, ago } from '../lib/format';
import { CAMPAIGN_STATUSES } from '../lib/constants';
import { PageHeader, Button, Card, CardHeader, Badge, Select, Input, Field, ErrorState, SkeletonRows, StatCard, IconButton, useConfirm, EmptyState } from '../components/ui';
import { DataTable } from '../components/data/DataTable';
import { BarsChart, DonutChart, TrendChart } from '../components/charts/Charts';
import { FormModal, MultiPicker } from '../components/forms/FormModal';
import { ExportMenu } from '../components/io/ExportMenu';
import { t as $t } from '../i18n';


const fmtCell = (v, f) => (v == null || v === '' ? '—' : f === 'currency' ? money(v) : f === 'percent' ? pct(v) : f === 'number' ? number(v) : f === 'date' ? date(v) : f === 'enum' ? humanize(v) : String(v));
const fmtSummary = (s) => (s.format ? fmtCell(s.value, s.format) : s.value);

export function ReportView({ report }) {
  const ch = report.chart;
  return (
    <div className="space-y-4">
      {report.savedSummary && <Card><p className="text-[13.5px] text-ink-2">{report.savedSummary}</p></Card>}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">{report.summary.map((s) => <StatCard key={s.label} label={$t(s.label)} value={fmtSummary(s)} />)}</div>
      {ch?.data?.length > 0 && (
        <Card>
          <CardHeader title={$t("Overview")} />
          {ch.type === 'pie' ? <DonutChart data={ch.data.map((d) => ({ name: d[ch.nameKey], value: d[ch.valueKey] }))} />
            : ch.type === 'line' ? <TrendChart data={ch.data} xKey={ch.xKey} series={ch.series} format={report.type === 'spending' ? 'money' : undefined} />
            : <BarsChart data={ch.data} xKey={ch.xKey} series={ch.series} format={['budget', 'client'].includes(report.type) ? 'money' : undefined} height={280} />}
        </Card>
      )}
      <Card padded={false}>
        <div className="p-5 pb-3"><CardHeader className="mb-0" title={$t("Details ({n})", { n: report.rows.length })} /></div>
        <DataTable dense rowKey="__i" rows={report.rows.map((r, i) => ({ ...r, __i: i }))} empty={{ icon: FileBarChart, title: $t("No records match these filters") }}
          columns={report.columns.map((c) => ({ key: c.key, header: $t(c.label), align: ['currency', 'number', 'percent'].includes(c.format) ? 'right' : undefined, render: (r) => (c.key === 'dataSource' ? <Badge tone={r[c.key]?.startsWith('Verified') ? 'emerald' : r[c.key] === 'No data' ? 'slate' : 'amber'}>{$t(r[c.key])}</Badge> : c.key === 'state' ? <Badge value={String(r[c.key]).toLowerCase()}>{humanize(r[c.key])}</Badge> : fmtCell(r[c.key], c.format)) }))} />
      </Card>
      {report.notes?.length > 0 && <div className="flex gap-2 text-[12.5px] text-ink-3"><Info className="size-4 shrink-0 mt-0.5" /><div>{report.notes.map((n) => <p key={n}>{$t(n)}</p>)}</div></div>}
    </div>
  );
}

export default function Reports() {
  const { isManager, can } = useAuth();
  const toast = useToast();
  const { data: types } = useApi('/reports/types');
  const o = useOptions(['clients', 'campaigns', 'audiences']);
  const [type, setType] = useState('campaign-performance');
  const [f, setF] = useState({ from: '', to: '', clientId: '', campaignId: '', audienceId: '', status: '' });
  const [ids, setIds] = useState([]);
  const params = useMemo(() => ({ ...f, ids: type === 'comparison' ? ids.join(',') : undefined }), [f, ids, type]);
  const ready = type !== 'comparison' || ids.length >= 2;
  const { data: report, loading, error, reload } = useApi(ready ? `/reports/${type}` : null, params);
  const saved = useApi('/reports/saved');
  const [saving, setSaving] = useState(false);
  const [viewSaved, setViewSaved] = useState(null);
  const [confirm, dialog] = useConfirm();
  const savedView = useApi(viewSaved ? `/reports/saved/${viewSaved.id}/view` : null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const toggleClient = async (r) => {
    try { await api.patch(`/reports/saved/${r.id}`, { clientVisible: !r.clientVisible }); toast.success(r.clientVisible ? 'Hidden from client' : 'Approved for client portal'); saved.reload(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); }
  };

  return (
    <div className="animate-fade space-y-5">
      <PageHeader title={$t("Reports")} subtitle={$t("Interactive, exportable reports built from your live data.")} actions={<>
        <Button variant="secondary" icon={Printer} onClick={() => window.print()} className="no-print">{$t("Print")}</Button>
        <Button variant="secondary" icon={Save} onClick={() => setSaving(true)} disabled={!report} className="no-print">{$t("Save report")}</Button>
        {ready && <ExportMenu url={`/reports/${type}/export`} params={params} formats={['pdf', 'xlsx', 'csv']} variant="primary" />}
      </>} />
      <div className="grid gap-5 xl:grid-cols-[280px_1fr]">
        <div className="space-y-4 no-print">
          <Card padded={false} className="p-2">
            {(types?.items ?? []).map((t) => (
              <button key={t.key} onClick={() => { setType(t.key); setViewSaved(null); }} className={clsx('w-full text-start px-3 h-9 rounded-lg text-[13.5px] font-medium flex items-center gap-2 transition', type === t.key && !viewSaved ? 'bg-brand-soft text-brand-ink font-semibold' : 'text-ink-2 hover:bg-surface-3')}>
                <FileBarChart className="size-4" />{$t(t.label)}
              </button>
            ))}
          </Card>
          <Card>
            <div className="eyebrow mb-3">{$t("Filters")}</div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2"><Field label={$t("From")}><Input type="date" value={f.from} onChange={set('from')} /></Field><Field label={$t("To")}><Input type="date" value={f.to} onChange={set('to')} /></Field></div>
              {o.clients?.length > 0 && <Field label={$t("Client")}><Select value={f.clientId} onChange={set('clientId')} options={o.clients} placeholder={$t("All clients")} /></Field>}
              {type !== 'comparison' && <Field label={$t("Campaign")}><Select value={f.campaignId} onChange={set('campaignId')} options={o.campaigns ?? []} placeholder={$t("All campaigns")} /></Field>}
              {can('view_audiences') && <Field label={$t("Audience")}><Select value={f.audienceId} onChange={set('audienceId')} options={o.audiences ?? []} placeholder={$t("All audiences")} /></Field>}
              <Field label={$t("Status")}><Select value={f.status} onChange={set('status')} options={CAMPAIGN_STATUSES} placeholder={$t("Any status")} /></Field>
              {type === 'comparison' && <Field label={$t("Campaigns to compare (2–6)")}><MultiPicker options={o.campaigns ?? []} value={ids} onChange={(v) => setIds(v.slice(0, 6))} /></Field>}
              <Button variant="ghost" size="sm" onClick={() => { setF({ from: '', to: '', clientId: '', campaignId: '', audienceId: '', status: '' }); setIds([]); }}>{$t("Reset filters")}</Button>
            </div>
          </Card>
          <Card>
            <CardHeader icon={BookmarkCheck} title={$t("Saved reports")} subtitle={isManager ? $t("Approve a report to publish it in the client portal") : undefined} className="mb-3" />
            {!saved.data?.items.length ? <p className="text-[12.5px] text-ink-3">{$t("No saved reports.")}</p> : (
              <ul className="space-y-1">{saved.data.items.map((r) => (
                <li key={r.id} className={clsx('flex items-center gap-1 rounded-lg ps-2 pe-1 py-1.5', viewSaved?.id === r.id ? 'bg-brand-soft' : 'hover:bg-surface-3')}>
                  <button className="flex-1 min-w-0 text-start" onClick={() => setViewSaved(r)}><span className="block text-[13px] font-semibold truncate">{r.title}</span><span className="text-[11px] text-ink-3">{$t((types?.items ?? []).find((x) => x.key === r.type)?.label ?? humanize(r.type))} · {ago(r.createdAt)}{r.clientVisible ? ` · ${$t('Shared')}` : ''}</span></button>
                  {isManager && r.clientId && <IconButton size="sm" icon={r.clientVisible ? Eye : EyeOff} label={r.clientVisible ? $t("Hide from client") : $t("Approve for client")} onClick={() => toggleClient(r)} />}
                  <IconButton size="sm" icon={Trash2} label={$t("Delete saved report")} onClick={() => confirm({ title: $t("Delete saved report?"), description: r.title, confirmLabel: $t("Delete"), onConfirm: async () => { await api.delete(`/reports/saved/${r.id}`); if (viewSaved?.id === r.id) setViewSaved(null); saved.reload(); } })} />
                </li>
              ))}</ul>
            )}
          </Card>
        </div>
        <div className="min-w-0">
          {viewSaved ? (
            <>
              <div className="flex items-center justify-between mb-4"><div><div className="eyebrow">{$t("Saved report")}</div><h2 className="text-xl font-extrabold">{viewSaved.title}</h2></div><ExportMenu url={`/reports/saved/${viewSaved.id}/export`} formats={['pdf', 'xlsx', 'csv']} /></div>
              {savedView.error ? <ErrorState message={savedView.error} /> : !savedView.data ? <SkeletonRows /> : <ReportView report={savedView.data} />}
            </>
          ) : !ready ? <Card><EmptyState icon={FileBarChart} title={$t("Select campaigns to compare")} description={$t("Choose at least two campaigns in the filters panel.")} /></Card>
            : error ? <ErrorState message={error} onRetry={reload} />
            : !report ? <SkeletonRows rows={8} />
            : <div className={clsx('transition-opacity', loading && 'opacity-60')}><div className="mb-4"><div className="eyebrow">{$t("Generated")}{' '}{date(report.generatedAt, 'MMM D, YYYY HH:mm')}</div><h2 className="text-xl font-extrabold">{$t(report.title)}</h2></div><ReportView report={report} /></div>}
        </div>
      </div>
      <FormModal open={saving} onClose={() => setSaving(false)} title={$t("Save report")} icon={Save} size="md" successMessage={$t("Report saved")}
        fields={[
          { name: 'title', label: $t("Title"), required: true },
          { name: 'summary', label: $t("Summary / commentary"), type: 'textarea', hint: $t("Shown above the report (and to the client if shared).") },
          { name: 'clientId', label: $t("Client"), type: 'select', options: o.clients ?? [], numeric: true, hint: $t("Link to a client to share it in their portal.") },
          { name: 'clientVisible', label: $t("Approve for client portal"), type: 'toggle', hidden: !isManager, hint: $t("The linked client can view and download it.") },
        ]}
        defaultValues={{ title: report?.title ?? '', summary: '', clientId: f.clientId, clientVisible: false }}
        onSubmit={async (p) => { await api.post('/reports/saved', { ...p, type, filters: params }); saved.reload(); }} />
      {dialog}
    </div>
  );
}
