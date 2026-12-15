import { useState } from 'react';
import dayjs from 'dayjs';
import { Segmented } from '../components/ui';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { Megaphone, Activity, CheckCircle2, CalendarClock, Building2, Users2, Wallet, Receipt, PiggyBank, AlertTriangle, Sparkles, RefreshCw, ArrowUpRight, Clock, ListChecks, TrendingUp } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { api, errorMessage } from '../lib/api';
import { money, number, shortDate, ago, monthLabel, humanize, daysUntil, pct } from '../lib/format';
import { STATUS_COLOR, SOURCE_LABEL } from '../lib/constants';
import { Card, CardHeader, StatCard, Badge, Progress, Avatar, PageHeader, PageSkeleton, ErrorState, EmptyState, Button, SourceNote, budgetTone } from '../components/ui';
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
    <Card className="relative overflow-hidden h-full">
      <div className="absolute -top-16 -end-16 size-48 rounded-full bg-gradient-to-br from-indigo-500/15 to-teal-500/15 blur-2xl pointer-events-none" />
      <CardHeader
        icon={Sparkles}
        title={$t("AI insights")}
        subtitle={state.at ? $t('Generated {time} from your live data', { time: ago(state.at) }) : $t("Prioritised recommendations from your real campaign data")}
        action={<Button size="sm" variant={state.text ? 'ghost' : 'soft'} icon={state.text ? RefreshCw : Sparkles} loading={state.loading} onClick={run}>{state.text ? $t("Refresh") : $t("Generate")}</Button>}
      />
      {state.error ? <p className="text-[13px] text-ink-2 bg-surface-2 rounded-xl p-3 border border-line">{state.error}</p>
        : state.text ? <div className="prose-chat text-[13.5px]"><ReactMarkdown>{state.text}</ReactMarkdown></div>
        : state.loading ? <div className="space-y-2">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-4" style={{ width: `${95 - i * 10}%` }} />)}</div>
        : <p className="text-[13px] text-ink-3">{$t("The assistant reads your campaigns, budgets and tasks (within your permissions) and summarises what needs attention this week. Generated on demand.")}</p>}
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

/** The campaigns at risk, first thing on the page, each one a click away. */
function AttentionPanel({ items }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 6);
  return (
    <section id="attention" className="card p-5 border-rose-200 dark:border-rose-500/30 bg-gradient-to-br from-rose-50/70 to-transparent dark:from-rose-500/10">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <span className="grid place-items-center size-9 rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300"><AlertTriangle className="size-[18px]" /></span>
          <div>
            <h2 className="font-extrabold text-[15px]">{$t('Needs attention')} <span className="text-rose-600 dark:text-rose-300">({items.length})</span></h2>
            <p className="text-[12.5px] text-ink-3">{$t('Budget, schedule and task risks — most urgent first')}</p>
          </div>
        </div>
        {items.length > 3 && <Button size="sm" variant="ghost" className={items.length > 6 ? '' : 'sm:hidden'} onClick={() => setAll((v) => !v)}>{all ? $t('Show less') : $t('Show all {n}', { n: items.length })}</Button>}
      </div>
      <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((a, i) => (
          <li key={a.id} className={!all && i >= 3 ? 'hidden sm:block' : undefined}>
            <Link to={`/campaigns/${a.id}`} className="flex flex-col h-full rounded-xl border border-line bg-surface p-3 hover:border-rose-300 hover:shadow-pop transition">
              <div className="flex items-center justify-between gap-2"><span className="font-semibold text-[13.5px] truncate">{a.name}</span><Badge value={a.status} /></div>
              <ul className="mt-1.5 space-y-0.5 flex-1">{a.reasons.map((r) => <li key={r} className="text-[12px] text-ink-2 flex gap-1.5"><span className="text-rose-500">•</span>{reasonText(r)}</li>)}</ul>
              <span className="mt-2 text-[12px] font-semibold text-brand inline-flex items-center gap-1">{$t('Open campaign')}<ArrowUpRight className="size-3.5" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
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
    { done: kpis.totalClients > 0, label: $t('Add your first client'), to: '/clients?new=1', icon: Building2 },
    { done: kpis.totalCampaigns > 0, label: $t('Create a campaign'), to: '/campaigns?new=1', icon: Megaphone },
    { done: (users.data?.total ?? 0) > 1, label: $t('Invite a team member'), to: '/employees?invite=1', icon: Users2 },
    { done: (expenses.data?.total ?? 0) > 0, label: $t('Record an expense'), to: '/budget', icon: Receipt },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (!left) return null;
  const dismiss = () => { localStorage.setItem(storeKey, '1'); setHidden(true); };
  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-extrabold text-[15px]">{$t('Get started')}</h2>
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
    <div className="space-y-6 animate-fade">
      <PageHeader
        eyebrow={dayjs().format('dddd، D MMMM')}
        title={$t(greet, { name: user.fullName.split(' ')[0] })}
        subtitle={k.needsAttention ? (k.needsAttention > 1 ? $t('{n} campaigns need your attention today.', { n: k.needsAttention }) : $t('1 campaign needs your attention today.')) : $t('Everything is on track. Here is your marketing at a glance.')}
        actions={<Button variant="secondary" size="sm" icon={RefreshCw} onClick={reload} loading={loading}>{$t("Refresh")}</Button>}
      />

      <GettingStarted kpis={k} />

      {d.attention.length > 0 && <AttentionPanel items={d.attention} />}

      {/* Four headline numbers; the rest sit in one quiet line underneath. */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard label={$t("Active")} value={number(k.activeCampaigns)} icon={Activity} tone="emerald" to="/campaigns?status=ACTIVE" hint={$t("running now")} />
        <StatCard label={$t("Needs attention")} value={number(k.needsAttention)} icon={AlertTriangle} tone={k.needsAttention ? 'rose' : 'emerald'} hint={k.needsAttention ? $t("See the list above") : $t("All clear")} />
        {d.viewer.showMoney ? (
          <>
            <StatCard label={$t("Total spent")} value={money(k.totalSpent, { compact: true })} icon={Receipt} tone="amber" to="/budget" hint={$t('{n} of {total} budget', { n: pct(k.utilization, 0), total: money(k.totalBudget, { compact: true }) })} />
            <StatCard label={$t("Remaining")} value={money(k.remainingBudget, { compact: true })} icon={PiggyBank} tone={k.remainingBudget < 0 ? 'rose' : 'emerald'} to="/budget" />
          </>
        ) : (
          <>
            <StatCard label={$t("Total campaigns")} value={number(k.totalCampaigns)} icon={Megaphone} to="/campaigns" />
            <StatCard label={$t("Upcoming")} value={number(k.upcomingCampaigns)} icon={CalendarClock} tone="brand" hint={$t("planned / draft")} />
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2 -mt-2">
        {[
          [Megaphone, $t('{n} campaigns', { n: number(k.totalCampaigns) }), '/campaigns'],
          [CheckCircle2, $t('{n} completed', { n: number(k.completedCampaigns) }), '/campaigns?status=COMPLETED'],
          [CalendarClock, $t('{n} upcoming', { n: number(k.upcomingCampaigns) }), '/campaigns?status=PLANNED'],
          [Building2, $t('{n} clients', { n: number(k.totalClients) }), '/clients'],
          [Users2, $t('{n} audiences', { n: number(k.totalAudiences) }), '/audiences'],
        ].map(([Icon, label, to]) => (
          <Link key={to} to={to} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-line bg-surface text-[12.5px] font-semibold text-ink-2 hover:border-brand/40 hover:text-brand transition-colors">
            <Icon className="size-3.5" />{label}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader icon={TrendingUp} title={$t("Campaign performance")} subtitle={$t("Monthly totals over the last 12 months")} action={<div className="flex flex-wrap items-center justify-end gap-2"><SourceNote sources={d.charts.performanceSources} /><Segmented size="sm" value={metric} onChange={setMetric} options={[{ value: 'impressions', label: $t("Impressions") }, { value: 'clicks', label: $t("Clicks") }, { value: 'conversions', label: $t("Conversions") }]} /></div>} />
          <TrendChart data={d.charts.performance} xKey="month" xFormatter={monthLabel} series={[{ key: metric, label: humanize(metric) }]} />
          {d.charts.performanceSources.length > 0 && <p className="text-[11.5px] text-ink-3 mt-2">{$t("Sources:")}{' '}{d.charts.performanceSources.map((s) => $t(SOURCE_LABEL[s] ?? s)).join(', ')}</p>}
        </Card>
        <Card>
          <CardHeader title={$t("Status distribution")} subtitle={$t("All campaigns you can access")} />
          <DonutChart data={d.charts.statusDistribution.map((s) => ({ name: s.status, value: s.count, color: STATUS_COLOR[s.status] }))} centerLabel={$t("campaigns")} height={180} />
        </Card>
      </div>

      <AiInsights />

      {d.viewer.showMoney && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader icon={Wallet} title={$t("Budget vs spending")} subtitle={$t("Largest campaigns by budget · spending = recorded expenses")} />
            <BarsChart data={d.charts.budgetVsSpend} xKey="name" format="money" series={[{ key: 'budget', label: $t("Budget") }, { key: 'spent', label: $t("Spent") }]} />
          </Card>
          <Card>
            <CardHeader title={$t("Budget alerts")} subtitle={$t("Campaigns near or over their limit")} />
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
          <CardHeader title={$t("Platform mix")} subtitle={$t("Campaigns per platform")} />
          <BarsChart data={d.charts.platformDistribution.map((p) => ({ ...p, name: humanize(p.platform) }))} xKey="name" layout="vertical" series={[{ key: 'count', label: $t("Campaigns") }]} height={Math.max(160, d.charts.platformDistribution.length * 30)} />
        </Card>
        <Card>
          <CardHeader title={$t("Audience growth")} subtitle={$t("Cumulative audience segments")} />
          <TrendChart data={d.charts.audienceGrowth} xKey="month" xFormatter={monthLabel} series={[{ key: 'audiences', label: $t("Audience segments") }]} height={200} />
        </Card>
        <Card>
          <CardHeader title={$t("Monthly activity")} subtitle={$t("Campaigns created per month")} />
          <BarsChart data={d.charts.monthlyActivity} xKey="month" xFormatter={monthLabel} series={[{ key: 'campaignsCreated', label: $t("Campaigns created") }]} height={200} />
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          <div className="p-5 pb-0"><CardHeader title={$t("Recent campaigns")} action={<Link to="/campaigns" className="text-[12.5px] font-semibold text-brand inline-flex items-center gap-1">{$t("View all")}<ArrowUpRight className="size-3.5" /></Link>} /></div>
          {!d.recentCampaigns.length ? <EmptyState compact title={$t("No campaigns yet")} /> : (
            <div className="divide-y divide-line">
              {d.recentCampaigns.map((c) => (
                <Link key={c.id} to={`/campaigns/${c.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface-2">
                  <span className="grid place-items-center size-9 rounded-xl bg-brand-soft text-brand-ink shrink-0"><Megaphone className="size-4" /></span>
                  <div className="min-w-0 flex-1"><div className="font-semibold text-[13.5px] truncate">{c.name}</div><div className="text-[12px] text-ink-3 truncate">{c.client?.name ?? $t("No client")} · {humanize(c.platform)}</div></div>
                  <div className="hidden sm:block w-32"><Progress value={c.progress} showLabel /></div>
                  <Badge value={c.status} />
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader icon={Clock} title={$t("Upcoming deadlines")} subtitle={$t("Next 14 days")} />
          {!d.upcomingDeadlines.length ? <EmptyState compact title={$t("Nothing due soon")} /> : (
            <ul className="space-y-1">
              {d.upcomingDeadlines.map((x) => {
                const days = daysUntil(x.date);
                return (
                  <li key={`${x.kind}-${x.id}`}>
                    <Link to={x.kind === 'task' ? `/tasks?open=${x.id}` : `/campaigns/${x.id}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface-2">
                      <span className="w-11 text-center shrink-0 rounded-lg bg-surface-3 py-1"><span className="block text-[10px] font-bold uppercase text-ink-3">{shortDate(x.date).split(' ')[0]}</span><span className="block text-[15px] font-extrabold leading-none">{shortDate(x.date).split(' ')[1]}</span></span>
                      <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold truncate">{x.title}</span><span className="block text-[11.5px] text-ink-3 truncate">{x.kind === 'task' ? `${x.campaign?.name ?? $t("Task")}${x.assignee ? ` · ${x.assignee}` : ''}` : $t("Campaign end date")}</span></span>
                      <span className={`text-[11.5px] font-semibold ${days <= 2 ? 'text-rose-500' : 'text-ink-3'}`}>{days === 0 ? $t("Today") : `${days}d`}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader icon={ListChecks} title={$t("Task overview")} action={<Link to="/tasks" className="text-[12.5px] font-semibold text-brand">{$t("Open board")}</Link>} />
          <div className="grid grid-cols-2 gap-3">
            {[['TODO', 'To do'], ['IN_PROGRESS', 'In progress'], ['IN_REVIEW', 'In review'], ['COMPLETED', 'Completed']].map(([key, l]) => (
              <div key={key} className="rounded-xl bg-surface-2 border border-line p-3"><div className="text-[12px] text-ink-3 font-semibold">{$t(l)}</div><div className="text-xl font-extrabold tabular-nums">{d.tasks[key] ?? 0}</div></div>
            ))}
          </div>
          {d.tasks.overdue > 0 && <Link to="/tasks?overdue=true" className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3 py-2 text-[13px] font-semibold"><AlertTriangle className="size-4" />{d.tasks.overdue}{' '}{$t("overdue task")}{d.tasks.overdue > 1 ? 's' : ''}</Link>}
        </Card>
        <Card>
          <CardHeader title={$t("Top campaigns")} subtitle={$t("By conversions")} />
          {!d.topCampaigns.length ? <EmptyState compact title={$t("No performance data")} description={$t("Record metrics or connect an integration to rank campaigns.")} /> : (
            <ol className="space-y-2.5">
              {d.topCampaigns.map((c, i) => (
                <li key={c.id}><Link to={`/campaigns/${c.id}?tab=performance`} className="flex items-center gap-3 hover:text-brand">
                  <span className="grid place-items-center size-7 rounded-lg bg-surface-3 text-[12px] font-bold">{i + 1}</span>
                  <span className="flex-1 min-w-0 text-[13px] font-semibold truncate">{c.name}</span>
                  <span className="text-[12.5px] tabular-nums text-ink-2">{number(c.conversions)}{' '}{$t("conv ·")}{' '}{pct(c.ctr)}{' '}{$t("CTR")}</span>
                </Link></li>
              ))}
            </ol>
          )}
        </Card>
        <Card>
          <CardHeader title={$t("Recent activity")} action={<Link to="/activity" className="text-[12.5px] font-semibold text-brand">{$t("All logs")}</Link>} />
          {!d.recentActivity.length ? <EmptyState compact title={$t("No activity yet")} /> : (
            <ul className="space-y-3">
              {d.recentActivity.slice(0, 6).map((a) => (
                <li key={a.id} className="flex gap-3">
                  {a.user ? <Avatar user={a.user} size={28} /> : <span className="size-7 rounded-full bg-surface-3" />}
                  <div className="min-w-0"><p className="text-[12.5px] text-ink-2 leading-snug"><b className="text-ink">{a.user?.fullName ?? $t("System")}</b> {a.description}</p><p className="text-[11px] text-ink-3">{ago(a.createdAt)}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
