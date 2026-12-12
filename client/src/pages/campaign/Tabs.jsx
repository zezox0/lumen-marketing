import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Paperclip, Download, Trash2, Users2, UserPlus, Receipt, PenTool, ListChecks, Flag, CheckCircle2, CalendarDays, Activity as ActivityIcon, BarChart3 } from 'lucide-react';
import clsx from 'clsx';
import { useApi } from '../../hooks/useApi';
import { useOptions } from '../../hooks/useOptions';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, download, errorMessage } from '../../lib/api';
import { money, number, pct, date, shortDate, dateTime, ago, humanize, bytes } from '../../lib/format';
import { SOURCE_LABEL } from '../../lib/constants';
import { Card, CardHeader, Badge, Progress, Avatar, KeyValue, Button, IconButton, EmptyState, SkeletonRows, ErrorState, Modal, useConfirm, SourceNote, budgetTone, StatCard } from '../../components/ui';
import { DataTable } from '../../components/data/DataTable';
import { TrendChart, DonutChart } from '../../components/charts/Charts';
import { MultiPicker, FormModal } from '../../components/forms/FormModal';
import { ExpenseFormModal, TaskFormModal, ContentFormModal } from '../../components/forms/entityForms';
import { t as $t } from '../../i18n';


export function OverviewTab({ c, reload }) {
  const { can } = useAuth();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const upload = async (files) => {
    if (!files?.length) return;
    const fd = new FormData();
    [...files].forEach((f) => fd.append('files', f));
    try { await api.post(`/campaigns/${c.id}/attachments`, fd); toast.success($t("Files uploaded")); reload(); } catch (e) { toast.error($t("Upload failed"), errorMessage(e)); }
  };
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="xl:col-span-2 space-y-4">
        <Card>
          <CardHeader title={$t("Campaign brief")} />
          <KeyValue items={[
            ['Objective', c.objective], ['Client', c.client ? <Link to={`/clients/${c.client.id}`} className="text-brand font-semibold">{c.client.name}</Link> : $t("Internal")],
            ['Type', humanize(c.type)], ['Platform', humanize(c.platform)], ['Start date', date(c.startDate)], ['End date', date(c.endDate)],
            ['Target audience', c.targetAudienceNote], ['Created by', c.createdBy?.fullName],
          ]} />
          {c.description && <div className="mt-5"><div className="eyebrow">{$t("Description")}</div><p className="mt-1 text-[13.5px] text-ink-2 whitespace-pre-wrap">{c.description}</p></div>}
          {c.expectedResults && <div className="mt-5"><div className="eyebrow">{$t("Expected results")}</div><p className="mt-1 text-[13.5px] text-ink-2 whitespace-pre-wrap">{c.expectedResults}</p></div>}
        </Card>
        {c.notes !== undefined && (
          <Card><CardHeader title={$t("Internal notes")} subtitle={$t("Visible to your team only")} />{c.notes ? <p className="text-[13.5px] text-ink-2 whitespace-pre-wrap">{c.notes}</p> : <p className="text-[13px] text-ink-3">{$t("No notes yet. Add notes from “Edit”.")}</p>}</Card>
        )}
      </div>
      <div className="space-y-4">
        <Card>
          <CardHeader title={$t("Tasks")} action={<Badge tone="slate" dot={false}>{c._count.tasks}{' '}{$t("total")}</Badge>} />
          <div className="grid grid-cols-2 gap-2">
            {[['TODO', 'To do'], ['IN_PROGRESS', 'In progress'], ['IN_REVIEW', 'In review'], ['COMPLETED', 'Done']].map(([k, l]) => <div key={k} className="rounded-xl bg-surface-2 border border-line px-3 py-2"><div className="text-[11.5px] text-ink-3">{$t(l)}</div><div className="font-extrabold text-lg">{c.taskStats?.[k] ?? 0}</div></div>)}
          </div>
        </Card>
        {c.attachments && (
          <Card>
            <CardHeader icon={Paperclip} title={$t("Attachments")} action={c.permissions.edit && <label className="cursor-pointer text-[12.5px] font-semibold text-brand">{$t("Upload")}<input type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} /></label>} />
            {!c.attachments.length ? <p className="text-[13px] text-ink-3">{$t("No files attached.")}</p> : (
              <ul className="space-y-1.5">
                {c.attachments.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                    <Paperclip className="size-4 text-ink-3" />
                    <span className="flex-1 min-w-0"><span className="block text-[13px] truncate">{a.fileName}</span><span className="text-[11px] text-ink-3">{bytes(a.size)} · {ago(a.createdAt)}</span></span>
                    <IconButton size="sm" icon={Download} label={$t("Download")} onClick={() => download(`/campaigns/${c.id}/attachments/${a.id}`).catch((e) => toast.error($t("Download failed"), errorMessage(e)))} />
                    {c.permissions.edit && <IconButton size="sm" icon={Trash2} label={$t("Delete file")} onClick={() => confirm({ title: $t("Delete file?"), description: `“${a.fileName}” will be removed permanently.`, confirmLabel: $t("Delete"), onConfirm: async () => { await api.delete(`/campaigns/${c.id}/attachments/${a.id}`); reload(); } })} />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
      {dialog}
    </div>
  );
}

const metricFields = [
  { name: 'date', label: 'Date', type: 'date', required: true },
  { name: 'impressions', label: 'Impressions', type: 'number', min: 0 },
  { name: 'reach', label: 'Reach', type: 'number', min: 0 },
  { name: 'clicks', label: 'Clicks', type: 'number', min: 0 },
  { name: 'conversions', label: 'Conversions', type: 'number', min: 0 },
  { name: 'leads', label: 'Leads', type: 'number', min: 0 },
  { name: 'engagement', label: 'Engagements', type: 'number', min: 0 },
  { name: 'spend', label: 'Ad spend (as reported)', type: 'money', min: 0 },
  { name: 'revenue', label: 'Revenue attributed', type: 'money', min: 0 },
  { name: 'notes', label: 'Notes / source', span: 2, placeholder: 'e.g. Copied from Meta Ads Manager export' },
];

export function PerformanceTab({ c }) {
  const { data, loading, error, reload } = useApi(`/campaigns/${c.id}/performance`);
  const [open, setOpen] = useState(false);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading && !data) return <SkeletonRows />;
  const t = data.totals;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SourceNote sources={data.sources} />
        {c.permissions.edit && <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>{$t("Record metrics")}</Button>}
      </div>
      {!data.hasData ? (
        <Card><EmptyState icon={BarChart3} title={$t("No performance data yet")} description={$t("Record daily metrics manually, import them, or connect Google Ads / Meta in Integrations to sync verified numbers.")} action={c.permissions.edit && <Button icon={Plus} onClick={() => setOpen(true)}>{$t("Record metrics")}</Button>} /></Card>
      ) : (
        <>
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard label={$t("Impressions")} value={number(t.impressions, { compact: true })} />
            <StatCard label={$t("Clicks")} value={number(t.clicks, { compact: true })} tone="teal" />
            <StatCard label={$t("Conversions")} value={number(t.conversions)} tone="emerald" />
            <StatCard label={$t("CTR")} value={pct(t.ctr)} tone="sky" />
            <StatCard label={$t("CPC")} value={t.cpc != null ? money(t.cpc) : '—'} tone="amber" />
            <StatCard label={$t("ROAS")} value={t.roas != null ? `${t.roas}×` : '—'} tone="brand" />
          </div>
          <Card>
            <CardHeader title={$t("Daily performance")} subtitle={$t("All sources combined")} />
            <TrendChart data={data.series.reduce((acc, m) => { const k = m.date.slice(0, 10); const e = acc.find((x) => x.date === k); if (e) { e.clicks += m.clicks; e.conversions += m.conversions; } else acc.push({ date: k, clicks: m.clicks, conversions: m.conversions }); return acc; }, [])} xKey="date" xFormatter={shortDate} series={[{ key: 'clicks', label: $t("Clicks") }, { key: 'conversions', label: $t("Conversions") }]} />
          </Card>
          <Card padded={false}>
            <div className="p-5 pb-3"><CardHeader className="mb-0" title={$t("By data source")} subtitle={$t("Verified = synced from an ad platform API. Manual/imported values are entered by your team.")} /></div>
            <DataTable rowKey="source" rows={Object.entries(data.bySource).map(([source, v]) => ({ source, ...v }))} columns={[
              { key: 'source', header: $t("Source"), render: (r) => <Badge value={r.source}>{SOURCE_LABEL[r.source] ?? r.source}</Badge> },
              { key: 'days', header: $t("Days"), align: 'right' },
              { key: 'impressions', header: $t("Impressions"), align: 'right', render: (r) => number(r.impressions) },
              { key: 'clicks', header: $t("Clicks"), align: 'right', render: (r) => number(r.clicks) },
              { key: 'conversions', header: $t("Conv."), align: 'right', render: (r) => number(r.conversions) },
              { key: 'ctr', header: $t("CTR"), align: 'right', render: (r) => pct(r.ctr) },
              { key: 'spend', header: $t("Spend"), align: 'right', render: (r) => (r.spend != null ? money(r.spend) : '—') },
            ]} />
          </Card>
        </>
      )}
      <FormModal open={open} onClose={() => setOpen(false)} title={$t("Record metrics")} subtitle={$t("Saved as MANUAL data — clearly labelled as unverified in all reports.")} icon={BarChart3} size="md"
        fields={metricFields} defaultValues={{ date: new Date().toISOString().slice(0, 10), impressions: 0, reach: 0, clicks: 0, conversions: 0, leads: 0, engagement: 0, spend: 0, revenue: 0, notes: '' }}
        successMessage={$t("Metrics recorded")} onSubmit={async (p) => { await api.post(`/campaigns/${c.id}/metrics`, p); reload(); }} />
    </div>
  );
}

export function AudienceTab({ c, reload }) {
  const { can } = useAuth();
  const toast = useToast();
  const o = useOptions(['audiences']);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState([]);
  const save = async () => {
    try { await api.put(`/campaigns/${c.id}/audiences`, { audienceIds: sel }); toast.success($t("Audiences updated")); setOpen(false); reload(); } catch (e) { toast.error($t("Could not update"), errorMessage(e)); }
  };
  return (
    <Card>
      <CardHeader icon={Users2} title={$t("Target audiences")} subtitle={c.targetAudienceNote} action={c.permissions.edit && can('view_audiences') && <Button size="sm" variant="secondary" onClick={() => { setSel(c.audiences.map((a) => a.id)); setOpen(true); }}>{$t("Manage audiences")}</Button>} />
      {!c.audiences.length ? <EmptyState compact icon={Users2} title={$t("No audiences linked")} description={$t("Link audience segments to target this campaign.")} /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {c.audiences.map((a) => (
            <Link key={a.id} to={`/audiences/${a.id}`} className="rounded-xl border border-line p-4 hover:border-brand/40 hover:bg-surface-2 transition">
              <div className="flex items-start justify-between gap-2"><div className="font-semibold">{a.name}</div><Badge tone="brand" dot={false}>{humanize(a.segmentType)}</Badge></div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[12.5px] text-ink-2">
                <span>{$t("Age:")}{' '}{a.ageMin ?? '?'}–{a.ageMax ?? '?'}</span><span>{$t("Size:")}{' '}{number(a.estimatedSize, { compact: true })}</span>
                <span className="col-span-2 truncate">📍 {a.location ?? '—'}</span>
                {a.interests && <span className="col-span-2 truncate text-ink-3">{a.interests}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={$t("Manage audiences")} footer={<><Button variant="secondary" onClick={() => setOpen(false)}>{$t("Cancel")}</Button><Button onClick={save}>{$t("Save")}</Button></>}>
        <MultiPicker options={o.audiences ?? []} value={sel} onChange={setSel} empty="No audiences exist yet." />
      </Modal>
    </Card>
  );
}

export function BudgetTab({ c }) {
  const { data, loading, error, reload } = useApi(`/budget/expenses`, { campaignId: c.id, pageSize: 100 });
  const [modal, setModal] = useState(null);
  const [confirm, dialog] = useConfirm();
  const toast = useToast();
  if (c.budgetHidden) return <Card><EmptyState title={$t("Budget not available")} description={$t("You don't have access to this campaign's budget.")} /></Card>;
  const byCat = {};
  (data?.items ?? []).forEach((e) => (byCat[e.category] = (byCat[e.category] ?? 0) + e.amount));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard label={$t("Budget")} value={money(c.budget)} />
        <StatCard label={$t("Spent")} value={money(c.spent)} tone="amber" />
        <StatCard label={$t("Remaining")} value={money(c.remaining)} tone={c.remaining < 0 ? 'rose' : 'emerald'} />
        <StatCard label={$t("Utilization")} value={pct(c.utilization)} tone={budgetTone(c.budgetState) === 'emerald' ? 'emerald' : budgetTone(c.budgetState)} hint={c.budgetState === 'over' ? $t("Over budget") : c.budgetState === 'warning' ? $t("Near the limit") : $t("Healthy")} />
      </div>
      <Card><Progress value={c.utilization} tone={budgetTone(c.budgetState)} showLabel /></Card>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          <div className="p-5 pb-3"><CardHeader className="mb-0" icon={Receipt} title={$t("Expenses")} action={c.permissions.manageBudget && <Button size="sm" icon={Plus} onClick={() => setModal({})}>{$t("Add expense")}</Button>} /></div>
          {error ? <ErrorState message={error} onRetry={reload} compact /> : (
            <DataTable loading={loading} rows={data?.items} empty={{ icon: Receipt, title: $t("No expenses recorded") }} columns={[
              { key: 'date', header: $t("Date"), render: (e) => shortDate(e.date) },
              { key: 'category', header: $t("Category"), render: (e) => humanize(e.category) },
              { key: 'vendor', header: $t("Vendor"), hide: 'md', render: (e) => e.vendor ?? '—' },
              { key: 'description', header: $t("Description"), hide: 'lg', render: (e) => <span className="text-ink-2">{e.description ?? '—'}</span> },
              { key: 'amount', header: $t("Amount"), align: 'right', render: (e) => <b>{money(e.amount)}</b> },
              { key: 'x', header: '', render: (e) => c.permissions.manageBudget && <div className="flex justify-end"><IconButton size="sm" icon={Trash2} label={$t("Delete expense")} onClick={() => confirm({ title: $t("Delete expense?"), description: `${money(e.amount)} on ${shortDate(e.date)} will be removed.`, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/budget/expenses/${e.id}`); reload(); toast.success($t("Expense deleted")); } catch (err) { toast.error($t("Failed"), errorMessage(err)); } } })} /></div> },
            ]} onRowClick={c.permissions.manageBudget ? (e) => setModal(e) : undefined} />
          )}
        </Card>
        <Card><CardHeader title={$t("By category")} /><DonutChart data={Object.entries(byCat).map(([name, value]) => ({ name, value: Math.round(value) }))} height={160} centerLabel={$t("spent")} centerValue={money(c.spent, { compact: true })} /></Card>
      </div>
      <ExpenseFormModal open={!!modal} record={modal?.id ? modal : null} campaignId={c.id} onClose={() => setModal(null)} onSaved={() => { reload(); window.dispatchEvent(new Event('campaign:refresh')); }} />
      {dialog}
    </div>
  );
}

export function TeamTab({ c, reload }) {
  const o = useOptions(['users']);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState([]);
  const save = async () => {
    try { await api.put(`/campaigns/${c.id}/assignments`, { userIds: sel }); toast.success($t("Team updated")); setOpen(false); reload(); } catch (e) { toast.error($t("Could not update"), errorMessage(e)); }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader icon={UserPlus} title={$t("Assigned employees")} action={c.permissions.assign && <Button size="sm" variant="secondary" onClick={() => { setSel(c.assignees.map((a) => a.id)); setOpen(true); }}>{$t("Manage")}</Button>} />
        {!c.assignees?.length ? <EmptyState compact title={$t("Nobody assigned")} /> : (
          <ul className="space-y-2">{c.assignees.map((u) => <li key={u.id}><Link to={`/employees/${u.id}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface-2"><Avatar user={u} size={36} /><div><div className="font-semibold text-[13.5px]">{u.fullName}</div><div className="text-[12px] text-ink-3">{u.jobTitle ?? u.email}</div></div></Link></li>)}</ul>
        )}
      </Card>
      <Card>
        <CardHeader title={c.team ? `Team · ${c.team.name}` : $t("Team")} subtitle={c.team ? $t("Team members can also see this campaign") : $t("No team assigned — set one from “Edit”")} />
        {c.team?.members?.length ? <ul className="space-y-2">{c.team.members.map((m) => <li key={m.user.id} className="flex items-center gap-3 p-2"><Avatar user={m.user} size={32} /><div><div className="font-semibold text-[13px]">{m.user.fullName}</div><div className="text-[12px] text-ink-3">{m.user.jobTitle}</div></div></li>)}</ul> : <p className="text-[13px] text-ink-3">—</p>}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title={$t("Assign employees")} subtitle={$t("Assigned people can see and work on this campaign.")} footer={<><Button variant="secondary" onClick={() => setOpen(false)}>{$t("Cancel")}</Button><Button onClick={save}>{$t("Save team")}</Button></>}>
        <MultiPicker options={o.users ?? []} value={sel} onChange={setSel} />
      </Modal>
    </div>
  );
}

export function ContentTab({ c }) {
  const { can } = useAuth();
  const { data, loading, error, reload } = useApi('/content', { campaignId: c.id, pageSize: 100, sortBy: 'publishDate', sortDir: 'asc' });
  const [modal, setModal] = useState(null);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <Card padded={false}>
      <div className="p-5 pb-3"><CardHeader className="mb-0" icon={PenTool} title={$t("Content & creatives")} action={can('manage_content') && <Button size="sm" icon={Plus} onClick={() => setModal({})}>{$t("New content")}</Button>} /></div>
      <DataTable loading={loading} rows={data?.items} empty={{ icon: PenTool, title: $t("No content yet") }} onRowClick={can('manage_content') ? setModal : undefined} columns={[
        { key: 'title', header: $t("Title"), render: (x) => <span className="font-semibold">{x.title}</span> },
        { key: 'type', header: $t("Type"), render: (x) => humanize(x.type) },
        { key: 'platform', header: $t("Platform"), hide: 'md', render: (x) => humanize(x.platform) },
        { key: 'publishDate', header: $t("Publish"), render: (x) => shortDate(x.publishDate) },
        { key: 'assignee', header: $t("Owner"), hide: 'lg', render: (x) => x.assignee?.fullName ?? '—' },
        { key: 'status', header: $t("Status"), render: (x) => <Badge value={x.status} /> },
      ]} />
      <ContentFormModal open={!!modal} record={modal?.id ? modal : null} defaults={{ campaignId: c.id }} onClose={() => setModal(null)} onSaved={reload} />
    </Card>
  );
}

export function TasksTab({ c }) {
  const { can } = useAuth();
  const { data, loading, error, reload } = useApi('/tasks', { campaignId: c.id, pageSize: 200, sortBy: 'dueDate', sortDir: 'asc' });
  const [modal, setModal] = useState(null);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <Card padded={false}>
      <div className="p-5 pb-3"><CardHeader className="mb-0" icon={ListChecks} title={$t("Campaign tasks")} action={can('manage_tasks') && <Button size="sm" icon={Plus} onClick={() => setModal({})}>{$t("New task")}</Button>} /></div>
      <DataTable loading={loading} rows={data?.items} empty={{ icon: ListChecks, title: $t("No tasks for this campaign") }} onRowClick={can('manage_tasks') || can('update_own_tasks') ? setModal : undefined} columns={[
        { key: 'title', header: $t("Task"), render: (t) => <span className={clsx('font-semibold', t.status === 'COMPLETED' && 'line-through text-ink-3')}>{t.title}</span> },
        { key: 'assignee', header: $t("Assignee"), hide: 'md', render: (t) => (t.assignee ? <span className="flex items-center gap-2"><Avatar user={t.assignee} size={22} />{t.assignee.fullName}</span> : '—') },
        { key: 'priority', header: $t("Priority"), render: (t) => <Badge value={t.priority} /> },
        { key: 'dueDate', header: $t("Due"), render: (t) => <span className={t.status !== 'COMPLETED' && t.dueDate && new Date(t.dueDate) < new Date() ? 'text-rose-500 font-semibold' : ''}>{shortDate(t.dueDate)}</span> },
        { key: 'status', header: $t("Status"), render: (t) => <Badge value={t.status} /> },
      ]} />
      <TaskFormModal open={!!modal} record={modal?.id ? modal : null} defaults={{ campaignId: c.id }} onClose={() => setModal(null)} onSaved={reload} />
    </Card>
  );
}

const KIND = { start: [Flag, 'text-emerald-500'], end: [CheckCircle2, 'text-brand'], task: [ListChecks, 'text-sky-500'], content: [PenTool, 'text-pink-500'], event: [CalendarDays, 'text-amber-500'] };

export function TimelineTab({ c, activityOnly }) {
  const { data, loading, error, reload } = useApi(`/campaigns/${c.id}/timeline`);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading && !data) return <SkeletonRows />;
  if (activityOnly) {
    return (
      <Card>
        <CardHeader icon={ActivityIcon} title={$t("Activity history")} subtitle={$t("Every change made to this campaign")} />
        {!data.activity.length ? <EmptyState compact title={$t("No activity yet")} /> : (
          <ol className="relative border-s border-line ms-3 space-y-5">
            {data.activity.map((a) => (
              <li key={a.id} className="ms-5">
                <span className="absolute -start-[5px] mt-1.5 size-2.5 rounded-full bg-brand ring-4 ring-surface" />
                <p className="text-[13px] text-ink-2"><b className="text-ink">{a.user?.fullName ?? $t("System")}</b> — {a.description}</p>
                <p className="text-[11.5px] text-ink-3">{dateTime(a.createdAt)}</p>
              </li>
            ))}
          </ol>
        )}
      </Card>
    );
  }
  const now = Date.now();
  return (
    <Card>
      <CardHeader icon={CalendarDays} title={$t("Campaign timeline")} subtitle={$t("Milestones, task deadlines, publishing dates and events")} />
      {!data.milestones.length ? <EmptyState compact title={$t("No dated items yet")} /> : (
        <ol className="relative border-s-2 border-line ms-4 space-y-4">
          {data.milestones.map((m, i) => {
            const [Icon, color] = KIND[m.kind];
            const past = new Date(m.date) < now;
            return (
              <li key={i} className="ms-6">
                <span className={clsx('absolute -start-[13px] grid place-items-center size-6 rounded-full bg-surface ring-2 ring-line', color)}><Icon className="size-3.5" /></span>
                <div className={clsx('flex flex-wrap items-center gap-2', past && 'opacity-70')}>
                  <span className="text-[12px] font-semibold text-ink-3 w-24">{date(m.date)}</span>
                  <span className="font-semibold text-[13.5px]">{$t(m.title)}</span>
                  {m.status && <Badge value={m.status} />}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
