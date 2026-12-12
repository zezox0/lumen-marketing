import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2, Link2, Users2, MapPin, Target } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { number, humanize, date } from '../lib/format';
import { SEGMENTS } from '../lib/constants';
import { Card, CardHeader, Badge, Button, KeyValue, PageHeader, PageSkeleton, ErrorState, EmptyState, Modal, useConfirm, StatCard, Progress } from '../components/ui';
import { AudienceFormModal } from '../components/forms/entityForms';
import { MultiPicker } from '../components/forms/FormModal';
import { ExportMenu } from '../components/io/ExportMenu';
import { t as $t } from '../i18n';


export default function AudienceDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { can } = useAuth();
  const toast = useToast();
  const { data: a, loading, error, reload } = useApi(`/audiences/${id}`);
  const o = useOptions(['campaigns']);
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [sel, setSel] = useState([]);
  const [confirm, dialog] = useConfirm();
  if (loading && !a) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const p = a.performance ?? {};
  const tags = (s) => (s ? s.split(/[,;]\s*/).filter(Boolean) : []);
  return (
    <div className="animate-fade space-y-5">
      <PageHeader eyebrow={SEGMENTS.find((x) => x.value === a.segmentType)?.label} title={a.name} subtitle={a.description} actions={<>
        <ExportMenu url="/reports/audience/export" params={{ audienceId: a.id }} formats={['pdf', 'xlsx']} label={$t("Report")} />
        {can('manage_audiences') && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>{$t("Edit")}</Button>}
        {can('manage_audiences') && <Button variant="danger-ghost" icon={Trash2} onClick={() => confirm({ title: $t("Delete audience?"), description: `“${a.name}” will be permanently deleted.`, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/audiences/${a.id}`); toast.success($t("Audience deleted")); nav('/audiences'); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } } })}>{$t("Delete")}</Button>}
      </>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard label={$t("Estimated size")} value={number(a.estimatedSize, { compact: true })} icon={Users2} />
        <StatCard label={$t("Linked campaigns")} value={a.campaigns.length} icon={Target} tone="teal" />
        <StatCard label={$t("Impressions")} value={number(p.impressions ?? 0, { compact: true })} tone="sky" hint={$t("from linked campaigns")} />
        <StatCard label={$t("Conversions")} value={number(p.conversions ?? 0)} tone="emerald" hint={$t("from linked campaigns")} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader title={$t("Profile")} />
          <KeyValue cols={2} items={[['Segment', humanize(a.segmentType)], ['Platform', humanize(a.platform)], ['Age range', a.ageMin != null || a.ageMax != null ? `${a.ageMin ?? '?'} – ${a.ageMax ?? '?'}` : '—'], ['Category', a.customerCategory], ['Client', a.client ? <Link className="text-brand font-semibold" to={`/clients/${a.client.id}`}>{a.client.name}</Link> : '—'], ['Created', date(a.createdAt)]]} />
          <div className="mt-5"><div className="eyebrow mb-1.5 flex items-center gap-1"><MapPin className="size-3" />{$t("Location")}</div><p className="text-[13.5px]">{a.location ?? '—'}</p></div>
          {[['Interests', a.interests], ['Behaviors', a.behaviors]].map(([l, v]) => (
            <div key={l} className="mt-5"><div className="eyebrow mb-1.5">{$t(l)}</div>{tags(v).length ? <div className="flex flex-wrap gap-1.5">{tags(v).map((t) => <span key={t} className="px-2.5 h-7 inline-flex items-center rounded-full bg-surface-3 text-[12.5px] text-ink-2">{t}</span>)}</div> : <p className="text-[13px] text-ink-3">—</p>}</div>
          ))}
          {a.notes && <div className="mt-5"><div className="eyebrow mb-1">{$t("Notes")}</div><p className="text-[13px] text-ink-2 whitespace-pre-wrap">{a.notes}</p></div>}
        </Card>
        <Card className="xl:col-span-2" padded={false}>
          <div className="p-5 pb-3"><CardHeader className="mb-0" title={$t("Campaigns targeting this audience")} action={can('manage_audiences') && <Button size="sm" variant="secondary" icon={Link2} onClick={() => { setSel(a.campaigns.map((c) => c.id)); setLinking(true); }}>{$t("Assign to campaigns")}</Button>} /></div>
          {!a.campaigns.length ? <EmptyState compact title={$t("Not used in any campaign yet")} /> : (
            <div className="divide-y divide-line">{a.campaigns.map((c) => (
              <Link key={c.id} to={`/campaigns/${c.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface-2">
                <div className="flex-1 min-w-0"><div className="font-semibold truncate">{c.name}</div><div className="text-[12px] text-ink-3">{humanize(c.platform)} · {date(c.startDate)} – {date(c.endDate)}</div></div>
                <div className="w-28 hidden sm:block"><Progress value={c.progress} showLabel /></div>
                <Badge value={c.status} />
              </Link>
            ))}</div>
          )}
        </Card>
      </div>
      <AudienceFormModal open={editing} record={a} onClose={() => setEditing(false)} onSaved={reload} />
      <Modal open={linking} onClose={() => setLinking(false)} title={$t("Assign to campaigns")} footer={<><Button variant="secondary" onClick={() => setLinking(false)}>{$t("Cancel")}</Button><Button onClick={async () => { try { await api.put(`/audiences/${a.id}/campaigns`, { campaignIds: sel }); toast.success($t("Campaigns updated")); setLinking(false); reload(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } }}>{$t("Save")}</Button></>}>
        <MultiPicker options={o.campaigns ?? []} value={sel} onChange={setSel} />
      </Modal>
      {dialog}
    </div>
  );
}
