import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Upload, ListChecks, KanbanSquare, List, Calendar, AlertTriangle, Trash2, MoreHorizontal, Pencil } from 'lucide-react';
import clsx from 'clsx';
import { useApi, useDebounce, useListState } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { shortDate, daysUntil } from '../lib/format';
import { TASK_STATUSES, PRIORITIES } from '../lib/constants';
import { PageHeader, Button, Card, Badge, Avatar, Select, SearchInput, Segmented, Checkbox, ErrorState, SkeletonCards, Menu, IconButton, useConfirm, StatCard } from '../components/ui';
import { DataTable, Pagination, FilterBar } from '../components/data/DataTable';
import { Board } from '../components/data/Board';
import { TaskFormModal } from '../components/forms/entityForms';
import { ExportMenu } from '../components/io/ExportMenu';
import { ImportWizard } from '../components/io/ImportWizard';
import { t as $t } from '../i18n';


const COLS = [
  { value: 'TODO', label: 'To Do', dot: 'bg-slate-400' },
  { value: 'IN_PROGRESS', label: 'In Progress', dot: 'bg-sky-500' },
  { value: 'IN_REVIEW', label: 'In Review', dot: 'bg-amber-500' },
  { value: 'COMPLETED', label: 'Completed', dot: 'bg-emerald-500' },
];
const PRIO_BAR = { LOW: 'bg-slate-300', MEDIUM: 'bg-sky-400', HIGH: 'bg-amber-400', URGENT: 'bg-rose-500' };

export default function Tasks() {
  const { user, can } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState(() => localStorage.getItem('tasks.view') ?? 'board');
  const [s, set] = useListState({ status: '', priority: '', assigneeId: '', campaignId: '', mine: !can('manage_tasks'), overdue: params.get('overdue') === 'true', sortBy: 'dueDate', sortDir: 'asc' });
  const search = useDebounce(s.search);
  const o = useOptions(['campaigns', 'users']);
  const board = view === 'board';
  const { data, loading, error, reload, setData } = useApi('/tasks', { ...s, search, mine: s.mine || undefined, overdue: s.overdue || undefined, ...(board ? { page: 1, pageSize: 500, status: '' } : {}) });
  const [modal, setModal] = useState(params.get('new') ? {} : null);
  const [importing, setImporting] = useState(false);
  const [confirm, dialog] = useConfirm();
  useEffect(() => { localStorage.setItem('tasks.view', view); }, [view]);
  useEffect(() => {
    const open = params.get('open');
    if (open) api.get(`/tasks/${open}`).then((r) => setModal(r.data)).catch(() => toast.error($t("Task not found or not accessible")));
    if (open || params.get('new')) { params.delete('open'); params.delete('new'); setParams(params, { replace: true }); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const canEdit = (t) => can('manage_tasks') || (can('update_own_tasks') && t.assigneeId === user.id);
  const move = async (t, status) => {
    if (!canEdit(t)) return toast.warning($t("Not allowed"), $t("You can only move tasks assigned to you."));
    setData((d) => ({ ...d, items: d.items.map((x) => (x.id === t.id ? { ...x, status } : x)) }));
    try { await api.patch(`/tasks/${t.id}`, { status }); reload(); } catch (e) { toast.error($t("Could not move task"), errorMessage(e)); reload(); }
  };
  const del = (t) => confirm({ title: $t("Delete task?"), description: `“${t.title}” will be permanently deleted.`, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/tasks/${t.id}`); toast.success($t("Task deleted")); reload(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } } });
  const overdue = (t) => t.status !== 'COMPLETED' && t.dueDate && new Date(t.dueDate) < new Date();

  const card = (t) => (
    <div onClick={() => setModal(t)} className="card p-3 hover:shadow-pop hover:border-line-strong transition relative overflow-hidden group">
      <span className={clsx('absolute start-0 top-0 bottom-0 w-1', PRIO_BAR[t.priority])} />
      <div className="flex items-start justify-between gap-2 ps-1">
        <div className={clsx('font-semibold text-[13.5px] leading-snug', t.status === 'COMPLETED' && 'line-through text-ink-3')}>{t.title}</div>
        {can('manage_tasks') && <span onClick={(e) => e.stopPropagation()}><Menu trigger={<IconButton size="sm" icon={MoreHorizontal} label={$t("Task actions")} className="opacity-0 group-hover:opacity-100 -me-1 -mt-1" />} items={[{ label: $t("Edit"), icon: Pencil, onClick: () => setModal(t) }, { label: $t("Delete"), icon: Trash2, danger: true, onClick: () => del(t) }]} /></span>}
      </div>
      {t.campaign && <div className="ps-1 mt-1 text-[11.5px] text-ink-3 truncate">{t.campaign.name}</div>}
      <div className="ps-1 mt-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5"><Badge value={t.priority} />{overdue(t) && <Badge tone="rose">{$t("Overdue")}</Badge>}</div>
        <div className="flex items-center gap-2">
          {t.dueDate && <span className={clsx('text-[11.5px] inline-flex items-center gap-1', overdue(t) ? 'text-rose-500 font-semibold' : 'text-ink-3')}><Calendar className="size-3" />{shortDate(t.dueDate)}</span>}
          {t.assignee && <Avatar user={t.assignee} size={22} />}
        </div>
      </div>
    </div>
  );

  return (
    <div className="animate-fade space-y-5">
      <PageHeader title={$t("Tasks")} subtitle={can('manage_tasks') ? $t("Plan and track work across every campaign.") : $t("Your assigned work.")} actions={<>
        {can('manage_tasks', 'export_reports') && <Button variant="secondary" icon={Upload} onClick={() => setImporting(true)}>{$t("Import")}</Button>}
        <ExportMenu url="/io/export/tasks" />
        {can('manage_tasks') && <Button icon={Plus} onClick={() => setModal({})}>{$t("New task")}</Button>}
      </>} />
      {data?.stats && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">
          {COLS.map((c) => <StatCard key={c.value} label={c.label} value={data.stats[c.value] ?? 0} tone={{ TODO: 'brand', IN_PROGRESS: 'sky', IN_REVIEW: 'amber', COMPLETED: 'emerald' }[c.value]} />)}
          <button onClick={() => set({ overdue: !s.overdue })} className="text-start"><StatCard label={$t("Overdue")} value={data.stats.overdue ?? 0} icon={AlertTriangle} tone="rose" hint={s.overdue ? $t("Filter on — click to clear") : $t("Click to filter")} /></button>
        </div>
      )}
      <Card padded={false}>
        <FilterBar right={<Segmented size="sm" value={view} onChange={setView} options={[{ value: 'board', label: $t("Board"), icon: KanbanSquare }, { value: 'list', label: $t("List"), icon: List }]} />}>
          <SearchInput value={s.search} onChange={(v) => set({ search: v })} placeholder={$t("Search tasks…")} className="flex-1 min-w-[200px]" />
          {!board && <Select value={s.status} onChange={(e) => set({ status: e.target.value })} options={TASK_STATUSES} placeholder={$t("All statuses")} />}
          <Select value={s.priority} onChange={(e) => set({ priority: e.target.value })} options={PRIORITIES} placeholder={$t("All priorities")} />
          {o.campaigns?.length > 0 && <Select value={s.campaignId} onChange={(e) => set({ campaignId: e.target.value })} options={o.campaigns} placeholder={$t("All campaigns")} />}
          {can('manage_tasks') && o.users?.length > 0 && <Select value={s.assigneeId} onChange={(e) => set({ assigneeId: e.target.value })} options={o.users} placeholder={$t("Everyone")} />}
          <Checkbox checked={s.mine} onChange={(v) => set({ mine: v })} label={$t("Only mine")} className="!min-w-0" />
          <Checkbox checked={s.overdue} onChange={(v) => set({ overdue: v })} label={$t("Overdue")} className="!min-w-0" />
        </FilterBar>
        {error ? <ErrorState message={error} onRetry={reload} /> : board ? (
          <div className="p-4">{loading && !data ? <SkeletonCards count={4} h="h-96" /> : <Board columns={COLS} items={data?.items ?? []} getColumn={(t) => t.status} onMove={move} canMove={canEdit} renderCard={card} />}</div>
        ) : (
          <>
            <DataTable rows={data?.items} loading={loading} sort={s} onSort={(sortBy, sortDir) => set({ sortBy, sortDir })} onRowClick={setModal} empty={{ icon: ListChecks, title: $t("No tasks match") }} columns={[
              { key: 'title', header: $t("Task"), sortable: true, render: (t) => <div><div className={clsx('font-semibold', t.status === 'COMPLETED' && 'line-through text-ink-3')}>{t.title}</div><div className="text-[12px] text-ink-3">{t.campaign?.name ?? t.client?.name ?? '—'}</div></div> },
              { key: 'assignee', header: $t("Assignee"), hide: 'md', render: (t) => (t.assignee ? <span className="flex items-center gap-2"><Avatar user={t.assignee} size={22} />{t.assignee.fullName}</span> : '—') },
              { key: 'priority', header: $t("Priority"), sortable: true, render: (t) => <Badge value={t.priority} /> },
              { key: 'dueDate', header: $t("Due"), sortable: true, render: (t) => <span className={overdue(t) ? 'text-rose-500 font-semibold' : ''}>{shortDate(t.dueDate)}{t.dueDate && t.status !== 'COMPLETED' && <span className="text-ink-3 font-normal text-[11.5px]"> · {daysUntil(t.dueDate)}d</span>}</span> },
              { key: 'status', header: $t("Status"), sortable: true, render: (t) => (canEdit(t) ? <span onClick={(e) => e.stopPropagation()}><Select value={t.status} onChange={(e) => move(t, e.target.value)} options={TASK_STATUSES} className="w-36" aria-label={$t("Status")} /></span> : <Badge value={t.status} />) },
            ]} />
            {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page })} />}
          </>
        )}
      </Card>
      <TaskFormModal open={!!modal} record={modal?.id ? modal : null} onClose={() => setModal(null)} onSaved={reload} />
      <ImportWizard entity="tasks" label={$t("tasks")} open={importing} onClose={() => setImporting(false)} onImported={reload} />
      {dialog}
    </div>
  );
}
