import { Link } from 'react-router-dom';
import { Megaphone, FileBarChart, PenTool, CalendarDays, Download } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { money, date, shortDate, humanize, pct } from '../../lib/format';
import { Card, CardHeader, Badge, Progress, PageSkeleton, ErrorState, EmptyState, StatCard, budgetTone } from '../../components/ui';
import { ExportMenu } from '../../components/io/ExportMenu';
import { t as $t } from '../../i18n';


export default function PortalHome() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi('/portal/overview');
  if (loading && !data) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const active = data.campaigns.filter((c) => c.status === 'ACTIVE').length;
  return (
    <div className="space-y-6 animate-fade">
      <div>
        <div className="eyebrow">{data.client?.companyName ?? data.client?.name}</div>
        <h1 className="text-[26px] font-extrabold tracking-tight">{$t('Welcome, {name}', { name: user.fullName.split(' ')[0] })}</h1>
        <p className="text-ink-2">{$t("Here's the latest on the campaigns we're running for you.")}</p>
      </div>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard label={$t("Campaigns")} value={data.campaigns.length} icon={Megaphone} />
        <StatCard label={$t("Active now")} value={active} tone="emerald" />
        <StatCard label={$t("Approved content")} value={data.content.length} icon={PenTool} tone="teal" />
        <StatCard label={$t("Reports")} value={data.reports.length} icon={FileBarChart} tone="sky" />
      </div>
      <Card padded={false}>
        <div className="p-5 pb-2"><CardHeader className="mb-0" icon={Megaphone} title={$t("Your campaigns")} /></div>
        {!data.campaigns.length ? <EmptyState title={$t("No campaigns shared yet")} description={$t("Your agency will share campaigns here as they are planned.")} /> : (
          <div className="divide-y divide-line">{data.campaigns.map((c) => (
            <Link key={c.id} to={`/portal/campaigns/${c.id}`} className="grid md:grid-cols-[1fr_180px_200px_auto] items-center gap-4 px-5 py-4 hover:bg-surface-2">
              <div className="min-w-0"><div className="font-bold truncate">{c.name}</div><div className="text-[12.5px] text-ink-3">{humanize(c.type)} · {humanize(c.platform)} · {date(c.startDate)} – {date(c.endDate)}</div></div>
              <Progress value={c.progress} showLabel />
              {c.budgetHidden ? <span className="text-[12px] text-ink-3">—</span> : <div><div className="text-[12px] text-ink-3">{money(c.spent)}{' '}{$t("of")}{' '}{money(c.budget)}</div><Progress value={c.utilization} tone={budgetTone(c.budgetState)} /></div>}
              <Badge value={c.status} />
            </Link>
          ))}</div>
        )}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={FileBarChart} title={$t("Approved reports")} />
          {!data.reports.length ? <p className="text-[13px] text-ink-3">{$t("No reports have been shared yet.")}</p> : (
            <ul className="space-y-2">{data.reports.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                <div className="flex-1 min-w-0"><div className="font-semibold text-[13.5px] truncate">{r.title}</div><div className="text-[12px] text-ink-3">{r.summary ?? humanize(r.type)} · {date(r.createdAt)}</div></div>
                <ExportMenu url={`/reports/saved/${r.id}/export`} formats={['pdf', 'xlsx']} size="sm" label="" requirePermission={false} />
              </li>
            ))}</ul>
          )}
        </Card>
        <Card>
          <CardHeader icon={PenTool} title={$t("Approved content")} action={<Link to="/portal/calendar" className="text-[12.5px] font-semibold text-brand inline-flex items-center gap-1"><CalendarDays className="size-3.5" />{$t("Timeline")}</Link>} />
          {!data.content.length ? <p className="text-[13px] text-ink-3">{$t("Approved posts and creatives will appear here.")}</p> : (
            <ul className="space-y-2">{data.content.map((x) => (
              <li key={x.id} className="rounded-xl border border-line p-3">
                <div className="flex items-center justify-between gap-2"><span className="font-semibold text-[13.5px] truncate">{x.title}</span><Badge value={x.status} /></div>
                <div className="text-[12px] text-ink-3">{humanize(x.type)} · {humanize(x.platform)} · {shortDate(x.publishDate)}{x.campaign && ` · ${x.campaign.name}`}</div>
                {x.caption && <p className="mt-1.5 text-[12.5px] text-ink-2 line-clamp-2">{x.caption}</p>}
              </li>
            ))}</ul>
          )}
        </Card>
      </div>
    </div>
  );
}

export { pct, Download };
