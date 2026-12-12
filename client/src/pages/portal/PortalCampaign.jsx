import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FileText } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { download, errorMessage } from '../../lib/api';
import { money, date, humanize, pct } from '../../lib/format';
import { Card, CardHeader, Badge, Progress, KeyValue, Button, PageSkeleton, ErrorState, StatCard, budgetTone } from '../../components/ui';
import { PerformanceTab, TimelineTab } from '../campaign/Tabs';
import { t as $t } from '../../i18n';


export default function PortalCampaign() {
  const { id } = useParams();
  const toast = useToast();
  const { data: c, loading, error, reload } = useApi(`/campaigns/${id}`);
  if (loading && !c) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-5 animate-fade">
      <Link to="/portal" className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink"><ArrowLeft className="size-4" />{$t("Back to overview")}</Link>
      <Card>
        <div className="flex flex-col md:flex-row md:items-start gap-4">
          <div className="flex-1">
            <div className="flex gap-2 mb-2"><Badge value={c.status} /><Badge tone="slate" dot={false}>{humanize(c.platform)}</Badge></div>
            <h1 className="text-2xl font-extrabold tracking-tight">{c.name}</h1>
            <p className="text-ink-2 mt-1">{c.objective}</p>
          </div>
          <Button variant="secondary" icon={FileText} onClick={() => download(`/io/campaign/${c.id}/pdf`).catch((e) => toast.error($t("Download failed"), errorMessage(e)))}>{$t("Download PDF")}</Button>
        </div>
        <div className="mt-5 max-w-md"><div className="text-[12px] text-ink-3 mb-1">{$t("Campaign progress")}</div><Progress value={c.progress} showLabel /></div>
      </Card>
      {!c.budgetHidden && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <StatCard label={$t("Budget")} value={money(c.budget)} />
          <StatCard label={$t("Spent")} value={money(c.spent)} tone="amber" />
          <StatCard label={$t("Remaining")} value={money(c.remaining)} tone="emerald" />
          <div className="card p-4"><div className="text-[12.5px] font-semibold text-ink-3">{$t("Utilisation")}</div><div className="text-2xl font-extrabold mt-2">{pct(c.utilization, 0)}</div><Progress className="mt-2" value={c.utilization} tone={budgetTone(c.budgetState)} /></div>
        </div>
      )}
      <Card><CardHeader title={$t("About this campaign")} /><KeyValue items={[['Type', humanize(c.type)], ['Start', date(c.startDate)], ['End', date(c.endDate)], ['Expected results', c.expectedResults]]} />{c.description && <p className="mt-4 text-[13.5px] text-ink-2 whitespace-pre-wrap">{c.description}</p>}</Card>
      <PerformanceTab c={{ ...c, permissions: { edit: false } }} />
      <TimelineTab c={c} />
    </div>
  );
}
