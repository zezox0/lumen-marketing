import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, PenTool, KanbanSquare, List, Image, Video, FileText, Mail, Megaphone, Film, Layers, Paperclip, Download, Trash2, CalendarDays } from 'lucide-react';
import { useApi, useDebounce, useListState } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, download, errorMessage } from '../lib/api';
import { shortDate, humanize, bytes, date } from '../lib/format';
import { CONTENT_TYPES, CONTENT_STATUSES, PLATFORMS } from '../lib/constants';
import { PageHeader, Button, Card, Badge, Avatar, Select, SearchInput, Segmented, ErrorState, SkeletonCards, Drawer, IconButton, useConfirm, KeyValue } from '../components/ui';
import { DataTable, FilterBar, Pagination } from '../components/data/DataTable';
import { Board } from '../components/data/Board';
import { ContentFormModal } from '../components/forms/entityForms';
import { t as $t } from '../i18n';


const TYPE_ICON = { POST: Image, VIDEO: Video, STORY: Layers, REEL: Film, AD: Megaphone, ARTICLE: FileText, EMAIL: Mail, CREATIVE: PenTool };
const COLS = [
  { value: 'IDEA', label: 'Ideas', dot: 'bg-slate-400' }, { value: 'DRAFT', label: 'Drafts', dot: 'bg-sky-500' },
  { value: 'IN_REVIEW', label: 'In Review', dot: 'bg-amber-500' }, { value: 'APPROVED', label: 'Approved', dot: 'bg-emerald-500' }, { value: 'PUBLISHED', label: 'Published', dot: 'bg-indigo-500' },
];

function ContentDrawer({ item, onClose, onEdit, onChanged }) {
  const { can } = useAuth();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const { data, reload } = useApi(item ? `/content/${item.id}` : null);
  const x = data ?? item;
  if (!item) return null;
  const upload = async (files) => {
    const fd = new FormData();
    [...files].forEach((f) => fd.append('files', f));
    try { await api.post(`/content/${item.id}/assets`, fd); toast.success($t("Assets uploaded")); reload(); } catch (e) { toast.error($t("Upload failed"), errorMessage(e)); }
  };
  const Icon = TYPE_ICON[x.type] ?? PenTool;
  return (
    <Drawer open onClose={onClose} title={$t("Content details")} width="max-w-lg">
      <div className="p-5 space-y-5">
        <div className="flex items-start gap-3"><span className="grid place-items-center size-11 rounded-xl bg-brand-soft text-brand-ink"><Icon className="size-5" /></span><div className="flex-1"><h3 className="font-bold text-lg leading-snug">{x.title}</h3><div className="mt-1 flex gap-1.5"><Badge value={x.status} /><Badge tone="slate" dot={false}>{humanize(x.type)}</Badge></div></div></div>
        <KeyValue items={[['Platform', humanize(x.platform)], ['Publishing date', date(x.publishDate)], ['Campaign', x.campaign?.name], ['Client', x.client?.name], ['Assigned to', x.assignee?.fullName]]} />
        {x.caption && <div><div className="eyebrow mb-1">{$t("Caption / copy")}</div><div className="rounded-xl bg-surface-2 border border-line p-3 text-[13.5px] whitespace-pre-wrap">{x.caption}</div></div>}
        {x.description && <div><div className="eyebrow mb-1">{$t("Brief")}</div><p className="text-[13.5px] text-ink-2 whitespace-pre-wrap">{x.description}</p></div>}
        <div>
          <div className="flex items-center justify-between mb-2"><div className="eyebrow">{$t("Assets")}</div>{can('manage_content') && <label className="cursor-pointer text-[12.5px] font-semibold text-brand">{$t("Upload")}<input type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} /></label>}</div>
          {!x.assets?.length ? <p className="text-[13px] text-ink-3">{$t("No files yet.")}</p> : x.assets.map((a) => (
            <div key={a.id} className="flex items-center gap-2 py-1.5"><Paperclip className="size-4 text-ink-3" /><span className="flex-1 text-[13px] truncate">{a.fileName} <span className="text-ink-3">· {bytes(a.size)}</span></span>
              <IconButton size="sm" icon={Download} label={$t("Download")} onClick={() => download(`/content/${item.id}/assets/${a.id}`)} />
              {can('manage_content') && <IconButton size="sm" icon={Trash2} label={$t("Delete")} onClick={() => confirm({ title: $t("Delete asset?"), description: a.fileName, confirmLabel: $t("Delete"), onConfirm: async () => { await api.delete(`/content/${item.id}/assets/${a.id}`); reload(); } })} />}
            </div>
          ))}
        </div>
        {can('manage_content') && (
          <div className="flex gap-2 pt-2 border-t border-line">
            <Button onClick={() => onEdit(x)}>{$t("Edit")}</Button>
            <Button variant="danger-ghost" icon={Trash2} onClick={() => confirm({ title: $t("Delete content?"), description: `“${x.title}” and its assets will be deleted permanently.`, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/content/${x.id}`); toast.success($t("Content deleted")); onChanged(); onClose(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } } })}>{$t("Delete")}</Button>
          </div>
        )}
      </div>
      {dialog}
    </Drawer>
  );
}

export default function Content() {
  const { can } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState('board');
  const [s, set] = useListState({ type: '', platform: '', campaignId: '', status: '', sortBy: 'publishDate', sortDir: 'asc' });
  const search = useDebounce(s.search);
  const o = useOptions(['campaigns']);
  const board = view === 'board';
  const { data, loading, error, reload, setData } = useApi('/content', { ...s, search, ...(board ? { pageSize: 500, page: 1, status: '' } : {}) });
  const [modal, setModal] = useState(null);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    const id = params.get('open');
    if (id) { api.get(`/content/${id}`).then((r) => setOpen(r.data)).catch(() => {}); params.delete('open'); setParams(params, { replace: true }); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const move = async (item, status) => {
    if (!can('manage_content')) return;
    setData((d) => ({ ...d, items: d.items.map((x) => (x.id === item.id ? { ...x, status } : x)) }));
    try { await api.patch(`/content/${item.id}`, { status }); } catch (e) { toast.error($t("Could not move"), errorMessage(e)); reload(); }
  };
  const card = (x) => {
    const Icon = TYPE_ICON[x.type] ?? PenTool;
    return (
      <button onClick={() => setOpen(x)} className="card p-3 w-full text-start hover:shadow-pop transition">
        <div className="flex items-center gap-2 text-[11.5px] text-ink-3 font-semibold"><Icon className="size-3.5 text-brand" />{humanize(x.type)}{x.platform && <span>· {humanize(x.platform)}</span>}</div>
        <div className="mt-1 font-semibold text-[13.5px] leading-snug line-clamp-2">{x.title}</div>
        {x.caption && <p className="mt-1 text-[12px] text-ink-3 line-clamp-2">{x.caption}</p>}
        <div className="mt-3 flex items-center justify-between text-[11.5px] text-ink-3">
          <span className="inline-flex items-center gap-1"><CalendarDays className="size-3" />{shortDate(x.publishDate)}</span>
          <span className="flex items-center gap-1.5">{x.assets?.length > 0 && <span className="inline-flex items-center gap-0.5"><Paperclip className="size-3" />{x.assets.length}</span>}{x.assignee && <Avatar user={x.assignee} size={20} />}</span>
        </div>
      </button>
    );
  };

  return (
    <div className="animate-fade space-y-5">
      <PageHeader title={$t("Content Studio")} subtitle={$t("Posts, videos, ads, articles and emails — from idea to published.")} actions={can('manage_content') && <Button icon={Plus} onClick={() => setModal({})}>{$t("New content")}</Button>} />
      <Card padded={false}>
        <FilterBar right={<Segmented size="sm" value={view} onChange={setView} options={[{ value: 'board', label: $t("Workflow"), icon: KanbanSquare }, { value: 'list', label: $t("Schedule"), icon: List }]} />}>
          <SearchInput value={s.search} onChange={(v) => set({ search: v })} placeholder={$t("Search titles and captions…")} className="flex-1 min-w-[200px]" />
          <Select value={s.type} onChange={(e) => set({ type: e.target.value })} options={CONTENT_TYPES} placeholder={$t("All types")} />
          <Select value={s.platform} onChange={(e) => set({ platform: e.target.value })} options={PLATFORMS} placeholder={$t("All platforms")} />
          {!board && <Select value={s.status} onChange={(e) => set({ status: e.target.value })} options={CONTENT_STATUSES} placeholder={$t("All statuses")} />}
          {o.campaigns?.length > 0 && <Select value={s.campaignId} onChange={(e) => set({ campaignId: e.target.value })} options={o.campaigns} placeholder={$t("All campaigns")} />}
        </FilterBar>
        {error ? <ErrorState message={error} onRetry={reload} /> : board ? (
          <div className="p-4">{loading && !data ? <SkeletonCards count={5} h="h-96" className="grid gap-4 grid-cols-5" /> : <Board columns={COLS} items={data?.items ?? []} getColumn={(x) => x.status} onMove={move} canMove={() => can('manage_content')} renderCard={card} />}</div>
        ) : (
          <>
            <DataTable rows={data?.items} loading={loading} sort={s} onSort={(sortBy, sortDir) => set({ sortBy, sortDir })} onRowClick={setOpen} empty={{ icon: PenTool, title: $t("No content yet") }} columns={[
              { key: 'publishDate', header: $t("Publish date"), sortable: true, render: (x) => <b>{shortDate(x.publishDate)}</b> },
              { key: 'title', header: $t("Title"), sortable: true, render: (x) => <span className="font-semibold">{x.title}</span> },
              { key: 'type', header: $t("Type"), render: (x) => humanize(x.type) },
              { key: 'platform', header: $t("Platform"), hide: 'md', render: (x) => humanize(x.platform) },
              { key: 'campaign', header: $t("Campaign"), hide: 'lg', render: (x) => x.campaign?.name ?? '—' },
              { key: 'assignee', header: $t("Owner"), hide: 'xl', render: (x) => x.assignee?.fullName ?? '—' },
              { key: 'status', header: $t("Status"), sortable: true, render: (x) => <Badge value={x.status} /> },
            ]} />
            {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page })} />}
          </>
        )}
      </Card>
      <ContentDrawer item={open} onClose={() => setOpen(null)} onEdit={(x) => { setOpen(null); setModal(x); }} onChanged={reload} />
      <ContentFormModal open={!!modal} record={modal?.id ? modal : null} onClose={() => setModal(null)} onSaved={reload} />
    </div>
  );
}
