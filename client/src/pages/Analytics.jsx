import { useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { LineChart as LineIcon, ShieldCheck, PenLine, Plug } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { number, pct, money, shortDate, humanize } from '../lib/format';
import { PLATFORMS, SOURCE_LABEL } from '../lib/constants';
import { PageHeader, Card, CardHeader, Select, Input, Segmented, ErrorState, PageSkeleton, StatCard, Badge, EmptyState, Button } from '../components/ui';
import { DataTable } from '../components/data/DataTable';
import { TrendChart, BarsChart } from '../components/charts/Charts';
import { t as $t } from '../i18n';


const RANGES = { '30': 30, '90': 90, '180': 180, '365': 365 };

export default function Analytics() {
  const [range, setRange] = useState('90');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [campaignId, setCampaignId] = useState('');
  const [clientId, setClientId] = useState('');
  const [platform, setPlatform] = useState('');
  const [source, setSource] = useState('');
  const [metric, setMetric] = useState('clicks');
  const o = useOptions(['campaigns', 'clients']);
  const from = range === 'custom' ? custom.from : dayjs().subtract(RANGES[range], 'day').format('YYYY-MM-DD');
  const to = range === 'custom' ? custom.to : dayjs().format('YYYY-MM-DD');
  const { data: d, loading, error, reload } = useApi('/analytics/performance', { from, to, campaignId, clientId, platform, source });
  if (loading && !d) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const t = d.totals;
  const verified = d.bySource.filter((s) => s.verified);
  const manual = d.bySource.filter((s) => !s.verified);

  return (
    <div className="animate-fade space-y-5">
      <PageHeader title={$t("Performance Analytics")} subtitle={$t("Impressions, clicks, conversions and efficiency — always labelled by data source.")} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 p-4">
          <Segmented size="sm" value={range} onChange={setRange} options={[{ value: '30', label: '30d' }, { value: '90', label: '90d' }, { value: '180', label: '6m' }, { value: '365', label: '12m' }, { value: 'custom', label: $t("Custom") }]} />
          {range === 'custom' && <><Input type="date" className="!w-40" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label={$t("From")} /><Input type="date" className="!w-40" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label={$t("To")} /></>}
          <Select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} options={o.campaigns ?? []} placeholder={$t("All campaigns")} className="w-48" />
          {o.clients?.length > 0 && <Select value={clientId} onChange={(e) => setClientId(e.target.value)} options={o.clients} placeholder={$t("All clients")} className="w-44" />}
          <Select value={platform} onChange={(e) => setPlatform(e.target.value)} options={PLATFORMS} placeholder={$t("All platforms")} className="w-40" />
          <Select value={source} onChange={(e) => setSource(e.target.value)} options={Object.entries(SOURCE_LABEL).map(([value, label]) => ({ value, label }))} placeholder={$t("All data sources")} className="w-48" />
        </div>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="flex items-start gap-3"><ShieldCheck className="size-5 text-emerald-500 shrink-0 mt-0.5" /><div><div className="font-semibold">{$t("Verified platform data")}</div><p className="text-[13px] text-ink-2">{verified.length ? verified.map((s) => $t('{source}: {n} impressions', { source: $t(SOURCE_LABEL[s.source]), n: number(s.impressions) })).join(' · ') : $t("No integration has synced data in this range.")}</p>{!verified.length && <Link to="/integrations"><Button size="xs" variant="soft" icon={Plug} className="mt-2">{$t("Connect integrations")}</Button></Link>}</div></Card>
        <Card className="flex items-start gap-3"><PenLine className="size-5 text-amber-500 shrink-0 mt-0.5" /><div><div className="font-semibold">{$t("Manual / imported data (unverified)")}</div><p className="text-[13px] text-ink-2">{manual.length ? manual.map((s) => $t('{source}: {n} impressions', { source: $t(SOURCE_LABEL[s.source]), n: number(s.impressions) })).join(' · ') : $t("None in this range.")}</p></div></Card>
      </div>
      {!d.hasData ? <Card><EmptyState icon={LineIcon} title={$t("No performance data in this range")} description={$t("Record metrics on a campaign's Performance tab, import them, or connect an ad platform.")} /></Card> : (
        <>
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard label={$t("Impressions")} value={number(t.impressions, { compact: true })} />
            <StatCard label={$t("Reach")} value={number(t.reach, { compact: true })} tone="teal" />
            <StatCard label={$t("Clicks")} value={number(t.clicks, { compact: true })} tone="sky" />
            <StatCard label={$t("Conversions")} value={number(t.conversions)} tone="emerald" />
            <StatCard label={$t("CTR")} value={pct(t.ctr, 2)} tone="brand" />
            <StatCard label={$t("Cost / conversion")} value={t.cpa != null ? money(t.cpa) : '—'} tone="amber" hint={$t("from reported ad spend")} />
          </div>
          <Card>
            <CardHeader title={$t("Trend")} subtitle={`${shortDate(d.from)} – ${shortDate(d.to)}`} action={<Segmented size="sm" value={metric} onChange={setMetric} options={[{ value: 'impressions', label: $t("Impr.") }, { value: 'clicks', label: $t("Clicks") }, { value: 'conversions', label: $t("Conv.") }, { value: 'engagement', label: $t("Engagement") }]} />} />
            <TrendChart data={d.series} xKey="date" xFormatter={shortDate} series={[{ key: metric, label: humanize(metric) }]} height={280} />
          </Card>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card><CardHeader title={$t("By platform")} /><BarsChart data={d.byPlatform.map((p) => ({ ...p, name: humanize(p.platform) }))} xKey="name" series={[{ key: 'clicks', label: $t("Clicks") }, { key: 'conversions', label: $t("Conversions") }]} /></Card>
            <Card padded={false}>
              <div className="p-5 pb-2"><CardHeader className="mb-0" title={$t("By data source")} /></div>
              <DataTable rowKey="source" rows={d.bySource} columns={[
                { key: 'source', header: $t("Source"), render: (r) => <Badge value={r.source}>{SOURCE_LABEL[r.source]}</Badge> },
                { key: 'impressions', header: $t("Impr."), align: 'right', render: (r) => number(r.impressions, { compact: true }) },
                { key: 'clicks', header: $t("Clicks"), align: 'right', render: (r) => number(r.clicks) },
                { key: 'conversions', header: $t("Conv."), align: 'right', render: (r) => number(r.conversions) },
                { key: 'ctr', header: $t("CTR"), align: 'right', render: (r) => pct(r.ctr, 2) },
              ]} />
            </Card>
          </div>
          <Card padded={false}>
            <div className="p-5 pb-2"><CardHeader className="mb-0" title={$t("Campaign leaderboard")} /></div>
            <DataTable rows={d.byCampaign} columns={[
              { key: 'name', header: $t("Campaign"), render: (r) => <Link to={`/campaigns/${r.id}?tab=performance`} className="font-semibold hover:text-brand">{r.name}</Link> },
              { key: 'impressions', header: $t("Impressions"), align: 'right', render: (r) => number(r.impressions) },
              { key: 'clicks', header: $t("Clicks"), align: 'right', render: (r) => number(r.clicks) },
              { key: 'conversions', header: $t("Conversions"), align: 'right', render: (r) => number(r.conversions) },
              { key: 'ctr', header: $t("CTR"), align: 'right', render: (r) => pct(r.ctr, 2) },
              { key: 'conversionRate', header: $t("Conv. rate"), align: 'right', hide: 'md', render: (r) => pct(r.conversionRate, 2) },
              { key: 'cpa', header: $t("CPA"), align: 'right', hide: 'md', render: (r) => (r.cpa != null ? money(r.cpa) : '—') },
            ]} />
          </Card>
        </>
      )}
    </div>
  );
}
