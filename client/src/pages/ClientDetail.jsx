import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2, Globe, Mail, Phone, MapPin, FileText, Download, Plus, Megaphone, Upload } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, download, errorMessage, safeUrl } from '../lib/api';
import { money, date, humanize, bytes, ago, initials } from '../lib/format';
import { STATUS_COLOR } from '../lib/constants';
import { Card, CardHeader, Badge, Button, IconButton, PageSkeleton, ErrorState, EmptyState, useConfirm, StatCard, Progress } from '../components/ui';
import { DataTable } from '../components/data/DataTable';
import { DonutChart } from '../components/charts/Charts';
import { ClientFormModal, CampaignFormModal } from '../components/forms/entityForms';
import { ExportMenu } from '../components/io/ExportMenu';
import { invalidateOptions } from '../hooks/useOptions';
import { t as $t } from '../i18n';


export default function ClientDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { can } = useAuth();
  const toast = useToast();
  const { data: c, loading, error, reload } = useApi(`/clients/${id}`);
  const [editing, setEditing] = useState(false);
  const [newCampaign, setNewCampaign] = useState(false);
  const [confirm, dialog] = useConfirm();
  if (loading && !c) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const s = c.summary;
  const del = () => confirm({
    title: $t("Delete client?"),
    description: s.campaignCount ? `“${c.name}” has ${s.campaignCount} campaign(s). They will be kept but no longer linked to a client. This cannot be undone.` : `“${c.name}” will be permanently deleted.`,
    confirmLabel: $t("Delete client"),
    onConfirm: async () => { try { await api.delete(`/clients/${c.id}?force=true`); invalidateOptions('clients'); toast.success($t("Client deleted")); nav('/clients'); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } },
  });
  const upload = async (files) => {
    const fd = new FormData();
    [...files].forEach((f) => fd.append('files', f));
    try { await api.post(`/clients/${c.id}/documents`, fd); toast.success($t("Documents uploaded")); reload(); } catch (e) { toast.error($t("Upload failed"), errorMessage(e)); }
  };
  return (
    <div className="animate-fade space-y-5">
      <Card className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-brand-soft/60 via-transparent to-accent-soft/60 pointer-events-none" />
        <div className="relative flex flex-col md:flex-row md:items-center gap-5">
          <span className="grid place-items-center size-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-teal-500 text-white text-xl font-extrabold shadow-lg">{initials(c.name)}</span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2"><h1 className="text-2xl font-extrabold tracking-tight">{c.name}</h1><Badge value={c.status} /></div>
            <p className="text-ink-2">{[c.companyName, c.industry].filter(Boolean).join(' · ')}</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
              {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 hover:text-brand"><Mail className="size-4" />{c.email}</a>}
              {c.phone && <span className="inline-flex items-center gap-1.5"><Phone className="size-4" />{c.phone}</span>}
              {c.website && <a href={safeUrl(c.website)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:text-brand"><Globe className="size-4" />{c.website.replace(/^https?:\/\//, '')}</a>}
              {c.address && <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{c.address}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <ExportMenu url="/reports/client/export" params={{ clientId: c.id }} formats={['pdf', 'xlsx']} label={$t("Client report")} />
            {can('manage_clients') && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>{$t("Edit")}</Button>}
            {can('manage_clients') && <IconButton icon={Trash2} label={$t("Delete client")} onClick={del} />}
          </div>
        </div>
      </Card>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard label={$t("Campaigns")} value={s.campaignCount} icon={Megaphone} />
        <StatCard label={$t("Active")} value={s.byStatus.ACTIVE ?? 0} tone="emerald" />
        {s.totalBudget !== undefined && <><StatCard label={$t("Total budget")} value={money(s.totalBudget)} tone="brand" /><StatCard label={$t("Spent")} value={money(s.totalSpent)} tone="amber" hint={$t('{n} remaining', { n: money(s.remaining) })} /></>}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          <div className="p-5 pb-3"><CardHeader className="mb-0" title={$t("Campaign history")} action={can('create_campaigns') && <Button size="sm" icon={Plus} onClick={() => setNewCampaign(true)}>{$t("New campaign")}</Button>} /></div>
          <DataTable rows={c.campaigns} onRowClick={(x) => nav(`/campaigns/${x.id}`)} empty={{ icon: Megaphone, title: $t("No campaigns for this client yet") }} columns={[
            { key: 'name', header: $t("Campaign"), render: (x) => <span className="font-semibold">{x.name}</span> },
            { key: 'type', header: $t("Type"), hide: 'lg', render: (x) => humanize(x.type) },
            { key: 'dates', header: $t("Dates"), hide: 'md', render: (x) => `${date(x.startDate)} – ${date(x.endDate)}` },
            { key: 'budget', header: $t("Budget / spent"), align: 'right', render: (x) => (x.budget !== undefined ? <div><div>{money(x.budget)}</div><div className="text-[12px] text-ink-3">{money(x.spent)}</div></div> : '—') },
            { key: 'progress', header: $t("Progress"), hide: 'sm', render: (x) => <Progress value={x.progress} className="w-24" showLabel /> },
            { key: 'status', header: $t("Status"), render: (x) => <Badge value={x.status} /> },
          ]} />
        </Card>
        <div className="space-y-4">
          <Card><CardHeader title={$t("Campaigns by status")} /><DonutChart height={150} data={Object.entries(s.byStatus).map(([name, value]) => ({ name, value, color: STATUS_COLOR[name] }))} centerLabel={$t("campaigns")} /></Card>
          {c.documents && (
            <Card>
              <CardHeader icon={FileText} title={$t("Documents")} action={can('manage_clients') && <label className="cursor-pointer inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand"><Upload className="size-3.5" />{$t("Upload")}<input type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} /></label>} />
              {!c.documents.length ? <p className="text-[13px] text-ink-3">{$t("No documents (contracts, briefs, brand guides).")}</p> : (
                <ul className="space-y-1">{c.documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                    <FileText className="size-4 text-ink-3" /><span className="flex-1 min-w-0"><span className="block text-[13px] truncate">{d.fileName}</span><span className="text-[11px] text-ink-3">{bytes(d.size)} · {ago(d.createdAt)}</span></span>
                    <IconButton size="sm" icon={Download} label={$t("Download")} onClick={() => download(`/clients/${c.id}/documents/${d.id}`)} />
                    {can('manage_clients') && <IconButton size="sm" icon={Trash2} label={$t("Delete")} onClick={() => confirm({ title: $t("Delete document?"), description: d.fileName, confirmLabel: $t("Delete"), onConfirm: async () => { await api.delete(`/clients/${c.id}/documents/${d.id}`); reload(); } })} />}
                  </li>
                ))}</ul>
              )}
            </Card>
          )}
          {c.notes && <Card><CardHeader title={$t("Notes")} /><p className="text-[13px] text-ink-2 whitespace-pre-wrap">{c.notes}</p></Card>}
        </div>
      </div>
      <ClientFormModal open={editing} record={c} onClose={() => setEditing(false)} onSaved={reload} />
      <CampaignFormModal open={newCampaign} record={{ clientId: c.id }} onClose={() => setNewCampaign(false)} onSaved={(x) => nav(`/campaigns/${x.id}`)} />
      {dialog}
    </div>
  );
}

export { Link };
