import { useState } from 'react';
import dayjs from 'dayjs';
import { Segmented } from '../components/ui';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { CheckCircle2, PiggyBank, RefreshCw, ChevronLeft } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { api, errorMessage } from '../lib/api';
import { money, number, shortDate, ago, monthLabel, humanize, daysUntil, pct } from '../lib/format';
import { STATUS_COLOR } from '../lib/constants';
import { Card, CardHeader, CountUp, IconButton, Badge, Progress, Avatar, PageHeader, PageSkeleton, ErrorState, EmptyState, Button, SourceNote, budgetTone } from '../components/ui';
import { TrendChart, BarsChart, DonutChart } from '../components/charts/Charts';
import { t as $t, getLang } from '../i18n';


function AiInsights() {
  const { can } = useAuth();
  const [state, setState] = useState({ loading: false, text: null, error: null, at: null });
  if (!can('use_ai_assistant')) return null;
  const run = async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const { data } = await api.post('/ai/insights');
      setState({ loading: false, text: data.text, at: data.generatedAt, error: null });
    } catch (err) {
      setState({ loading: false, text: null, error: errorMessage(err), at: null });
    }
  };
  return (
    <Card>
      <CardHeader
        className={state.text || state.error || state.loading ? undefined : 'mb-0'}
        title={$t('This week, summed up')}
        subtitle={state.at ? $t('Generated {time} from your live data', { time: ago(state.at) }) : $t('Written by the assistant from your campaigns, budgets and tasks.')}
        action={<Button size="sm" variant="secondary" loading={state.loading} onClick={run}>{state.text ? $t('Refresh') : $t('Write the summary')}</Button>}
      />
      {state.error ? <p className="text-[13px] text-ink-2 bg-surface-2 rounded-xl p-3 border border-line">{state.error}</p>
        : state.text ? <div className="prose-chat text-[13.5px]"><ReactMarkdown>{state.text}</ReactMarkdown></div>
        : state.loading ? <div className="space-y-2">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-4" style={{ width: `${95 - i * 10}%` }} />)}</div>
        : null}
    </Card>
  );
}

// The API words each risk in English (the AI assistant reads the same text); show it in the reader's language.
const REASONS = [
  [/^Over budget by ([\d.]+)$/, (m) => $t('Over budget by {n}', { n: money(Number(m[1])) })],
  [/^([\d.]+)% of budget used$/, (m) => $t('{n}% of budget used', { n: m[1] })],
  [/^Past end date but still active$/, () => $t('Past end date but still active')],
  [/^Start date passed but not yet active$/, () => $t('Start date passed but not yet active')],
  [/^Progress (\d+)% vs (\d+)% of timeline elapsed$/, (m) => $t('Progress {p}% vs {t}% of timeline elapsed', { p: m[1], t: m[2] })],
  [/^Ends in (\d+) days at (\d+)% progress$/, (m) => $t('Ends in {d} days at {p}% progress', { d: m[1], p: m[2] })],
  [/^(\d+) overdue tasks?$/, (m) => $t('{n} overdue tasks', { n: m[1] })],
];
const reasonText = (r) => {
  if (getLang() !== 'ar') return r;
  for (const [re, fn] of REASONS) { const m = r.match(re); if (m) return fn(m); }
  return r;
};

/** The campaigns at risk as a worklist: what is wrong reads in one line, the campaign is one click away. */
function AttentionList({ items }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 5);
  const urgent = (a) => a.reasons.some((r) => /^Over budget|^Past end date/.test(r));
  return (
    <Card padded={false} id="attention" className="xl:col-span-2 flex flex-col">
      <h2 className="px-5 pt-4 pb-3 font-semibold text-[15px]">{$t('Needs attention')}</h2>
      {!items.length ? <p className="px-5 pb-5 text-[13.5px] text-ink-3">{$t('Nothing is late or over budget.')}</p> : (
        <ul className="rise border-t border-line divide-y divide-line">
          {shown.map((a) => (
            <li key={a.id}>
              <Link to={`/campaigns/${a.id}`} className="group flex items-center gap-4 px-5 py-3 hover:bg-surface-2 transition-colors">
                <span aria-hidden="true" className={`size-1.5 rounded-full shrink-0 ${urgent(a) ? 'bg-rose-500' : 'bg-amber-400'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-[14px] truncate"><bdi>{a.name}</bdi></span>
                  <span className="block text-[12.5px] text-ink-3 line-clamp-2 sm:line-clamp-1">{a.reasons.map(reasonText).join(getLang() === 'ar' ? '، ' : ', ')}</span>
                </span>
                <ChevronLeft className="size-4 text-ink-3 opacity-0 group-hover:opacity-100 transition-opacity ltr:rotate-180" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items.length > 5 && <button type="button" onClick={() => setAll((v) => !v)} className="w-full border-t border-line py-2.5 text-[13px] font-medium text-brand hover:bg-surface-2 transition-colors mt-auto">{all ? $t('Show less') : $t('Show all {n}', { n: items.length })}</button>}
    </Card>
  );
}

/** Tasks and campaign endings in the next two weeks, soonest first. */
function Deadlines({ items }) {
  return (
    <Card padded={false}>
      <h2 className="px-5 pt-4 pb-3 font-semibold text-[15px]">{$t('Next 14 days')}</h2>
      {!items.length ? <p className="px-5 pb-5 text-[13.5px] text-ink-3">{$t('Nothing due soon')}</p> : (
        <ul className="rise border-t border-line divide-y divide-line">
          {items.slice(0, 5).map((x) => {
            const days = daysUntil(x.date);
            return (
              <li key={`${x.kind}-${x.id}`}>
                <Link to={x.kind === 'task' ? `/tasks?open=${x.id}` : `/campaigns/${x.id}`} className="flex items-baseline gap-3 px-5 py-3 hover:bg-surface-2 transition-colors">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium truncate"><bdi>{x.kind === 'task' ? x.title : x.title.replace(/ ends$/, '')}</bdi></span>
                    <span className="block text-[12.5px] text-ink-3 truncate">{x.kind === 'task' ? (x.assignee ?? x.campaign?.name ?? $t('Task')) : $t('Campaign end date')}</span>
                  </span>
                  <span className={`text-[12.5px] whitespace-nowrap ${days <= 2 ? 'text-rose-600 dark:text-rose-300 font-medium' : 'text-ink-3'}`}>{days === 0 ? $t('Today') : days === 1 ? $t('Tomorrow') : shortDate(x.date)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** The month in one strip: numbers side by side, separated by rules instead of boxes. */
function Figures({ k, showMoney, overdue }) {
  const short = (n) => money(n, { compact: true });
  const cells = [
    { label: $t('Active campaigns'), value: k.activeCampaigns, format: number, note: $t('of {n} in total', { n: number(k.totalCampaigns) }), to: '/campaigns?status=ACTIVE' },
    ...(showMoney ? [
      { label: $t('Total spent'), value: k.totalSpent, format: short, note: $t('{n} of {total} budget', { n: pct(k.utilization, 0), total: short(k.totalBudget) }), to: '/budget' },
      { label: $t('Remaining'), value: k.remainingBudget, format: short, bad: k.remainingBudget < 0, note: $t('across all campaigns'), to: '/budget' },
    ] : [
      { label: $t('Upcoming'), value: k.upcomingCampaigns, format: number, note: $t('planned / draft'), to: '/campaigns?status=PLANNED' },
      { label: $t('Completed'), value: k.completedCampaigns, format: number, note: $t('campaigns'), to: '/campaigns?status=COMPLETED' },
    ]),
    { label: $t('Overdue tasks'), value: overdue, format: number, bad: overdue > 0, note: $t('{n} clients', { n: number(k.totalClients) }), hideNote: true, to: '/tasks?overdue=true' },
  ];
  return (
    <Card padded={false} className="grid grid-cols-2 lg:grid-cols-4 overflow-hidden">
      {cells.map((c, i) => (
        <Link key={c.label} to={c.to} className={`px-5 py-4 hover:bg-surface-2 transition-colors border-line ${i % 2 ? 'border-s' : ''} ${i > 1 ? 'border-t lg:border-t-0' : ''} ${i === 2 ? 'lg:border-s' : ''}`}>
          <div className="text-[13px] text-ink-3">{c.label}</div>
          <div className={`mt-1 text-[22px] font-semibold leading-tight ${c.bad ? 'text-rose-600 dark:text-rose-300' : ''}`}><CountUp value={c.value} format={c.format} /></div>
          <div className="mt-0.5 text-[12.5px] text-ink-3">{c.hideNote ? (overdue ? $t('waiting for someone') : $t('nothing late')) : c.note}</div>
        </Link>
      ))}
    </Card>
  );
}

/**
 * First-run checklist for managers: four steps that set up a working account. Each step ticks itself off
 * from real data; the card hides once everything is done (or when dismissed).
 */
function GettingStarted({ kpis }) {
  const { can, user } = useAuth();
  const manager = can('manage_employees');
  // Per person: a new company's owner sees the checklist even if someone else hid it on this browser.
  const storeKey = `gettingStarted.dismissed.${user.id}`;
  const [hidden, setHidden] = useState(() => localStorage.getItem(storeKey) === '1');
  const users = useApi(manager && !hidden ? '/users' : null, { pageSize: 1 });
  const expenses = useApi(manager && !hidden && can('view_budgets') ? '/budget/expenses' : null, { pageSize: 1 });
  if (!manager || hidden || users.loading || expenses.loading) return null;
  const steps = [
    { done: kpis.totalClients > 0, label: $t('Add your first client'), to: '/clients?new=1' },
    { done: kpis.totalCampaigns > 0, label: $t('Create a campaign'), to: '/campaigns?new=1' },
    { done: (users.data?.total ?? 0) > 1, label: $t('Invite a team member'), to: '/employees?invite=1' },
    { done: (expenses.data?.total ?? 0) > 0, label: $t('Record an expense'), to: '/budget' },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (!left) return null;
  const dismiss = () => { localStorage.setItem(storeKey, '1'); setHidden(true); };
  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-[15px]">{$t('Get started')}</h2>
          <p className="text-[12.5px] text-ink-3">{$t('{done} of {total} steps done', { done: steps.length - left, total: steps.length })}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={dismiss}>{$t('Hide')}</Button>
      </div>
      <Progress value={((steps.length - left) / steps.length) * 100} className="my-3" />
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.to}>
            <Link to={s.to} className={`flex items-center gap-3 rounded-xl border p-3 transition ${s.done ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10' : 'border-line hover:border-brand/40 hover:bg-surface-2'}`}>
              <span className={`grid place-items-center size-8 rounded-full text-[13px] font-bold shrink-0 ${s.done ? 'bg-emerald-500 text-white' : 'bg-brand-soft text-brand-ink'}`}>{s.done ? <CheckCircle2 className="size-4" /> : i + 1}</span>
              <span className={`text-[13px] font-semibold ${s.done ? 'text-ink-3 line-through' : ''}`}>{s.label}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data: d, loading, error, reload } = useApi('/analytics/dashboard');
  const [metric, setMetric] = useState('clicks');
  if (loading && !d) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const k = d.kpis;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning, {name}' : hour < 18 ? 'Good afternoon, {name}' : 'Good evening, {name}';

  return (
    <div className="space-y-5">
      <PageHeader
        title={$t(greet, { name: user.fullName.split(' ')[0] })}
        subtitle={`${dayjs().format(getLang() === 'ar' ? 'dddd D MMMM' : 'dddd, D MMMM')}${k.needsAttention ? ` · ${k.needsAttention > 1 ? $t('{n} campaigns need your attention today.', { n: k.needsAttention }) : $t('1 campaign needs your attention today.')}` : ''}`}
        actions={<IconButton icon={RefreshCw} label={$t("Refresh")} onClick={reload} className={`hidden md:inline-grid ${loading ? 'animate-spin' : ''}`} />}
      />

      <GettingStarted kpis={k} />

      <div className="grid gap-4 xl:grid-cols-3">
        <AttentionList items={d.attention} />
        <Deadlines items={d.upcomingDeadlines} />
      </div>

      <Figures k={k} showMoney={d.viewer.showMoney} overdue={d.tasks.overdue} />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={$t("Campaign performance")} subtitle={$t('Last 12 months')} action={<div className="flex flex-wrap items-center justify-end gap-2"><SourceNote sources={d.charts.performanceSources} /><Segmented size="sm" value={metric} onChange={setMetric} options={[{ value: 'impressions', label: $t("Impressions") }, { value: 'clicks', label: $t("Clicks") }, { value: 'conversions', label: $t("Conversions") }]} /></div>} />
          <TrendChart height={320} data={d.charts.performance} xKey="month" xFormatter={monthLabel} series={[{ key: metric, label: humanize(metric) }]} />
        </Card>
        <Card>
          <CardHeader title={$t('Campaigns by status')} />
          <DonutChart data={d.charts.statusDistribution.map((s) => ({ name: s.status, value: s.count, color: STATUS_COLOR[s.status] }))} centerLabel={$t("campaigns")} height={180} />
        </Card>
      </div>

      <AiInsights />

      {d.viewer.showMoney && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader title={$t("Budget vs spending")} subtitle={$t('Largest campaigns')} />
            <BarsChart data={d.charts.budgetVsSpend} xKey="name" format="money" series={[{ key: 'budget', label: $t("Budget") }, { key: 'spent', label: $t("Spent") }]} height={290} />
          </Card>
          <Card>
            <CardHeader title={$t('Close to the limit')} />
            {!d.budgetAlerts.length ? <EmptyState compact icon={PiggyBank} title={$t("Budgets healthy")} description={$t("No campaign is near its budget limit.")} /> : (
              <ul className="space-y-3">
                {d.budgetAlerts.map((b) => (
                  <li key={b.id}>
                    <Link to={`/campaigns/${b.id}?tab=budget`} className="block group">
                      <div className="flex justify-between text-[13px] mb-1.5"><span className="font-semibold truncate group-hover:text-brand">{b.name}</span><span className="tabular-nums text-ink-2">{money(b.spent)} / {money(b.budget)}</span></div>
                      <Progress value={b.utilization} tone={budgetTone(b.budgetState)} showLabel />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader title={$t('Campaigns per platform')} />
          <BarsChart data={d.charts.platformDistribution.map((p) => ({ ...p, name: humanize(p.platform) }))} xKey="name" layout="vertical" series={[{ key: 'count', label: $t("Campaigns") }]} height={Math.max(160, d.charts.platformDistribution.length * 30)} />
        </Card>
        <Card>
          <CardHeader title={$t('Audience growth')} />
          <TrendChart data={d.charts.audienceGrowth} xKey="month" xFormatter={monthLabel} series={[{ key: 'audiences', label: $t("Audience segments") }]} height={280} />
        </Card>
        <Card>
          <CardHeader title={$t('Campaigns created per month')} />
          <BarsChart data={d.charts.monthlyActivity} xKey="month" xFormatter={monthLabel} series={[{ key: 'campaignsCreated', label: $t("Campaigns created") }]} height={280} />
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          <div className="p-5 pb-0"><CardHeader title={$t("Recent campaigns")} action={<Link to="/campaigns" className="text-[13px] font-medium text-brand hover:underline">{$t("View all")}</Link>} /></div>
          {!d.recentCampaigns.length ? <EmptyState compact title={$t("No campaigns yet")} /> : (
            <div className="divide-y divide-line">
              {d.recentCampaigns.map((c) => (
                <Link key={c.id} to={`/campaigns/${c.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface-2">
                  <div className="min-w-0 flex-1"><div className="font-semibold text-[13.5px] truncate">{c.name}</div><div className="text-[12px] text-ink-3 truncate">{c.client?.name ?? $t("No client")} · {humanize(c.platform)}</div></div>
                  <div className="hidden sm:block w-32"><Progress value={c.progress} showLabel /></div>
                  <span className="w-24 text-end"><Badge value={c.status} /></span>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title={$t("Tasks")} action={<Link to="/tasks" className="text-[13px] font-medium text-brand hover:underline">{$t("Open board")}</Link>} />
          <dl className="divide-y divide-line -my-2">
            {[['TODO', 'To do'], ['IN_PROGRESS', 'In progress'], ['IN_REVIEW', 'In review'], ['COMPLETED', 'Completed']].map(([key, l]) => (
              <div key={key} className="flex items-baseline justify-between py-2.5"><dt className="text-[13.5px] text-ink-2">{$t(l)}</dt><dd className="text-[16px] font-semibold tabular-nums">{d.tasks[key] ?? 0}</dd></div>
            ))}
          </dl>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={$t('Most conversions')} />
          {!d.topCampaigns.length ? <EmptyState compact title={$t("No performance data")} description={$t("Record metrics or connect an integration to rank campaigns.")} /> : (
            <ol className="space-y-2.5">
              {d.topCampaigns.map((c, i) => (
                <li key={c.id}><Link to={`/campaigns/${c.id}?tab=performance`} className="flex items-center gap-3 hover:text-brand">
                  <span className="w-4 text-[13px] text-ink-3 tabular-nums">{i + 1}</span>
                  <span className="flex-1 min-w-0 text-[13px] font-semibold truncate">{c.name}</span>
                  <span className="text-[12.5px] tabular-nums text-ink-2">{number(c.conversions)}{' '}{$t("conv ·")}{' '}{pct(c.ctr)}{' '}{$t("CTR")}</span>
                </Link></li>
              ))}
            </ol>
          )}
        </Card>
        <Card>
          <CardHeader title={$t("Recent activity")} action={<Link to="/activity" className="text-[13px] font-medium text-brand hover:underline">{$t("All logs")}</Link>} />
          {!d.recentActivity.length ? <EmptyState compact title={$t("No activity yet")} /> : (
            <ul className="space-y-3">
              {d.recentActivity.slice(0, 6).map((a) => (
                <li key={a.id} className="flex gap-3">
                  {a.user ? <Avatar user={a.user} size={28} /> : <span className="size-7 rounded-full bg-surface-3" />}
                  <div className="min-w-0"><p className="text-[12.5px] text-ink-2 leading-snug"><b className="text-ink">{a.user?.fullName ?? $t("System")}</b> <bdi>{a.user && a.description.startsWith(a.user.fullName) ? a.description.slice(a.user.fullName.length).trim() : a.description}</bdi></p><p className="text-[11px] text-ink-3">{ago(a.createdAt)}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
