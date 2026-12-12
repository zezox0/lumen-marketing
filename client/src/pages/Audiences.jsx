import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Upload, Users2, GitCompare, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react';
import { useApi, useDebounce, useListState } from '../hooks/useApi';
import { useOptions, invalidateOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { number, humanize, pct, date } from '../lib/format';
import { SEGMENTS, PLATFORMS } from '../lib/constants';
import { PageHeader, Button, Card, CardHeader, Badge, Select, SearchInput, Menu, IconButton, useConfirm, ErrorState, Modal, Checkbox, StatCard, Spinner } from '../components/ui';
import { DataTable, Pagination, FilterBar } from '../components/data/DataTable';
import { DonutChart, TrendChart, BarsChart } from '../components/charts/Charts';
import { AudienceFormModal } from '../components/forms/entityForms';
import { ExportMenu } from '../components/io/ExportMenu';
import { ImportWizard } from '../components/io/ImportWizard';
import { monthLabel } from '../lib/format';
import { t as $t } from '../i18n';


function CompareModal({ ids, open, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!open) return;
    setData(null); setError(null);
    api.get('/audiences/compare', { params: { ids: ids.join(',') } }).then((r) => setData(r.data.items)).catch((e) => setError(errorMessage(e)));
  }, [open, ids]);
  const rows = [
    ['Segment', (a) => humanize(a.segmentType)], ['Platform', (a) => humanize(a.platform)], ['Age range', (a) => `${a.ageMin ?? '?'}–${a.ageMax ?? '?'}`],
    ['Location', (a) => a.location ?? '—'], ['Estimated size', (a) => number(a.estimatedSize)], ['Client', (a) => a.client?.name ?? '—'],
    ['Campaigns', (a) => a.campaignCount], ['Impressions', (a) => number(a.impressions)], ['Clicks', (a) => number(a.clicks)],
    ['Conversions', (a) => number(a.conversions)], ['CTR', (a) => pct(a.ctr)], ['Interests', (a) => a.interests ?? '—'],
  ];
  return (
    <Modal open={open} onClose={onClose} size="xl" icon={GitCompare} title={$t("Compare audiences")} subtitle={$t("Performance aggregates metrics from campaigns linked to each audience.")}>
      {error ? <ErrorState message={error} compact /> : !data ? <div className="grid place-items-center py-10"><Spinner /></div> : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead><tr><th className="text-start p-2 w-40" />{data.map((a) => <th key={a.id} className="text-start p-2 font-bold text-ink">{a.name}</th>)}</tr></thead>
            <tbody>{rows.map(([l, f]) => <tr key={l} className="border-t border-line"><td className="p-2 text-ink-3 font-semibold">{l}</td>{data.map((a) => <td key={a.id} className="p-2 text-ink-2 align-top">{f(a)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

export default function Audiences() {
  const { can } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [s, set] = useListState({ segmentType: '', platform: '', clientId: '', sortBy: 'createdAt', sortDir: 'desc' });
  const search = useDebounce(s.search);
  const o = useOptions(['clients']);
  const { data, loading, error, reload } = useApi('/audiences', { ...s, search });
  const { data: stats, reload: reloadStats } = useApi('/audiences/analytics');
  const [modal, setModal] = useState(params.get('new') ? {} : null);
  const [importing, setImporting] = useState(false);
  const [selected, setSelected] = useState([]);
  const [comparing, setComparing] = useState(false);
  const [confirm, dialog] = useConfirm();
  useEffect(() => { if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { reload(); reloadStats(); invalidateOptions('audiences'); };
  const toggle = (id) => setSelected((x) => (x.includes(id) ? x.filter((i) => i !== id) : x.length >= 4 ? x : [...x, id]));

  const columns = [
    { key: 'sel', header: '', className: 'w-8', render: (a) => <span onClick={(e) => e.stopPropagation()}><Checkbox checked={selected.includes(a.id)} onChange={() => toggle(a.id)} aria-label={`Select ${a.name}`} /></span> },
    { key: 'name', header: $t("Audience"), sortable: true, render: (a) => <div><Link to={`/audiences/${a.id}`} className="font-semibold hover:text-brand">{a.name}</Link><div className="text-[12px] text-ink-3 truncate max-w-xs">{a.location ?? '—'}</div></div> },
    { key: 'segmentType', header: $t("Segment"), sortable: true, render: (a) => <Badge tone="brand" dot={false}>{SEGMENTS.find((x) => x.value === a.segmentType)?.label}</Badge> },
    { key: 'platform', header: $t("Platform"), hide: 'md', render: (a) => humanize(a.platform) },
    { key: 'age', header: $t("Age"), hide: 'lg', render: (a) => (a.ageMin != null || a.ageMax != null ? `${a.ageMin ?? '?'}–${a.ageMax ?? '?'}` : '—') },
    { key: 'estimatedSize', header: $t("Est. size"), sortable: true, align: 'right', render: (a) => number(a.estimatedSize, { compact: true }) },
    { key: 'campaigns', header: $t("Campaigns"), align: 'right', hide: 'sm', render: (a) => a._count.campaigns },
    { key: 'client', header: $t("Client"), hide: 'xl', render: (a) => a.client?.name ?? '—' },
    { key: 'x', header: '', className: 'w-10', render: (a) => can('manage_audiences') && <Menu trigger={<IconButton size="sm" icon={MoreHorizontal} label={$t("Actions")} />} items={[
      { label: $t("Edit"), icon: Pencil, onClick: () => setModal(a) },
      { label: $t("Delete"), icon: Trash2, danger: true, onClick: () => confirm({ title: $t("Delete audience?"), description: `“${a.name}” will be removed and unlinked from ${a._count.campaigns} campaign(s).`, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/audiences/${a.id}`); toast.success($t("Audience deleted")); refresh(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } } }) },
    ]} /> },
  ];

  return (
    <div className="animate-fade space-y-5">
      <PageHeader title={$t("Audiences")} subtitle={$t("Segments you target across campaigns — demographics, interests and behaviours.")} actions={<>
        {can('manage_audiences', 'export_reports') && <Button variant="secondary" icon={Upload} onClick={() => setImporting(true)}>{$t("Import")}</Button>}
        <ExportMenu url="/io/export/audiences" />
        {can('manage_audiences') && <Button icon={Plus} onClick={() => setModal({})}>{$t("New audience")}</Button>}
      </>} />
      {stats && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-1">
            <StatCard label={$t("Audience segments")} value={number(stats.total)} icon={Users2} />
            <StatCard label={$t("Total estimated reach")} value={number(stats.totalEstimatedSize, { compact: true })} tone="teal" hint={$t("sum of estimated sizes")} />
          </div>
          <Card><CardHeader title={$t("By segment")} /><DonutChart height={150} data={stats.bySegment.map((x) => ({ name: x.segment, value: x.count }))} centerLabel={$t("segments")} /></Card>
          <Card><CardHeader title={$t("Estimated reach growth")} /><TrendChart height={170} data={stats.growth} xKey="month" xFormatter={monthLabel} series={[{ key: 'reach', label: $t("Estimated reach") }]} /></Card>
        </div>
      )}
      <Card padded={false}>
        <FilterBar right={selected.length > 0 && <div className="flex items-center gap-2"><span className="text-[12.5px] text-ink-3">{selected.length}{' '}{$t("selected")}</span><Button size="sm" icon={GitCompare} disabled={selected.length < 2} onClick={() => setComparing(true)}>{$t("Compare")}</Button><IconButton size="sm" icon={X} label={$t("Clear selection")} onClick={() => setSelected([])} /></div>}>
          <SearchInput value={s.search} onChange={(v) => set({ search: v })} placeholder={$t("Search name, location, interests…")} className="flex-1 min-w-[220px]" />
          <Select value={s.segmentType} onChange={(e) => set({ segmentType: e.target.value })} options={SEGMENTS} placeholder={$t("All segments")} />
          <Select value={s.platform} onChange={(e) => set({ platform: e.target.value })} options={PLATFORMS} placeholder={$t("All platforms")} />
          {o.clients?.length > 0 && <Select value={s.clientId} onChange={(e) => set({ clientId: e.target.value })} options={o.clients} placeholder={$t("All clients")} />}
        </FilterBar>
        {error ? <ErrorState message={error} onRetry={reload} /> : <DataTable columns={columns} rows={data?.items} loading={loading} sort={s} onSort={(sortBy, sortDir) => set({ sortBy, sortDir })} onRowClick={(a) => nav(`/audiences/${a.id}`)} empty={{ icon: Users2, title: $t("No audiences yet"), description: $t("Create a segment or import a list from Excel/CSV.") }} />}
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page })} />}
      </Card>
      {stats?.byPlatform?.length > 0 && <Card><CardHeader title={$t("Estimated size by platform")} /><BarsChart data={stats.byPlatform.map((p) => ({ name: humanize(p.platform), size: p.size }))} xKey="name" series={[{ key: 'size', label: $t("Estimated size") }]} height={220} /></Card>}
      <AudienceFormModal open={!!modal} record={modal?.id ? modal : null} onClose={() => setModal(null)} onSaved={refresh} />
      <ImportWizard entity="audiences" label={$t("audiences")} open={importing} onClose={() => setImporting(false)} onImported={refresh} />
      <CompareModal ids={selected} open={comparing} onClose={() => setComparing(false)} />
      {dialog}
    </div>
  );
}

export { date };
