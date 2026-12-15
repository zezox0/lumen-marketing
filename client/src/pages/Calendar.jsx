import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { ChevronLeft, ChevronRight, Plus, Flag, CheckCircle2, ListChecks, PenTool, CalendarDays, Trash2, Pencil } from 'lucide-react';
import clsx from 'clsx';
import { useApi } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { humanize, date } from '../lib/format';
import { PageHeader, Button, Card, Badge, Select, Segmented, ErrorState, Modal, useConfirm, Spinner, IconButton } from '../components/ui';
import { EventFormModal } from '../components/forms/entityForms';
import { t as $t } from '../i18n';


const KINDS = {
  campaign_start: { label: 'Campaign start', icon: Flag, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20', filter: 'campaign' },
  campaign_end: { label: 'Campaign end', icon: CheckCircle2, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20', filter: 'campaign' },
  task: { label: 'Task deadline', icon: ListChecks, cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20', filter: 'task' },
  content: { label: 'Content publishing', icon: PenTool, cls: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-500/10 dark:text-pink-300 dark:border-pink-500/20', filter: 'content' },
  event: { label: 'Event / deadline', icon: CalendarDays, cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20', filter: 'event' },
};
const FILTERS = [['campaign', 'Campaigns'], ['task', 'Tasks'], ['content', 'Content'], ['event', 'Events']];

function Chip({ item, onClick, full }) {
  const k = KINDS[item.kind];
  return (
    <button onClick={() => onClick(item)} className={clsx('w-full text-start flex items-center gap-1.5 px-1.5 rounded-md border text-[11.5px] font-medium truncate hover:brightness-95 transition', full ? 'py-2 text-[13px]' : 'h-6', k.cls)} title={item.title}>
      <k.icon className="size-3 shrink-0" /><span className="truncate">{item.title}</span>
    </button>
  );
}

export default function CalendarPage() {
  const { isClient } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [view, setView] = useState('month');
  const [cursor, setCursor] = useState(dayjs());
  const [types, setTypes] = useState(new Set(FILTERS.map((f) => f[0])));
  const [campaignId, setCampaignId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [selected, setSelected] = useState(null);
  const [eventModal, setEventModal] = useState(null);
  const [confirm, dialog] = useConfirm();
  const o = useOptions(['campaigns', 'users']);

  const range = useMemo(() => {
    if (view === 'month') { const s = cursor.startOf('month').startOf('week'); return [s, s.add(41, 'day').endOf('day')]; }
    if (view === 'week') { const s = cursor.startOf('week'); return [s, s.add(6, 'day').endOf('day')]; }
    return [cursor.startOf('day'), cursor.endOf('day')];
  }, [view, cursor]);
  const { data, loading, error, reload } = useApi('/calendar', { from: range[0].toISOString(), to: range[1].toISOString(), types: [...types].join(','), campaignId, assigneeId });
  const byDay = useMemo(() => {
    const m = new Map();
    (data?.items ?? []).forEach((i) => { const k = dayjs(i.date).format('YYYY-MM-DD'); m.set(k, [...(m.get(k) ?? []), i]); });
    return m;
  }, [data]);

  const step = (n) => setCursor(cursor.add(n, view === 'month' ? 'month' : view === 'week' ? 'week' : 'day'));
  const title = view === 'month' ? cursor.format('MMMM YYYY') : view === 'week' ? `${range[0].format('MMM D')} – ${range[1].format('MMM D, YYYY')}` : cursor.format('dddd, MMMM D, YYYY');
  const toggleType = (t) => setTypes((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n.size ? n : s; });
  const open = (i) => setSelected(i);
  const days = [];
  for (let d = range[0]; d.isBefore(range[1]); d = d.add(1, 'day')) days.push(d);

  return (
    <div className="animate-fade space-y-5">
      <PageHeader title={$t("Marketing Calendar")} subtitle={$t("Campaign dates, deadlines, publishing schedule and events in one view.")} actions={!isClient && <Button icon={Plus} onClick={() => setEventModal({ date: cursor.toDate() })}>{$t("New event")}</Button>} />
      <Card padded={false}>
        <div className="flex flex-col xl:flex-row xl:items-center gap-3 p-4 border-b border-line">
          <div className="flex items-center gap-2">
            <IconButton icon={ChevronLeft} label={$t("Previous")} onClick={() => step(-1)} />
            <Button variant="secondary" size="sm" onClick={() => setCursor(dayjs())}>{$t("Today")}</Button>
            <IconButton icon={ChevronRight} label={$t("Next")} onClick={() => step(1)} />
            <h2 className="ms-2 font-extrabold text-[17px] tracking-tight min-w-[180px]">{title}</h2>
            {loading && <Spinner className="size-4" />}
          </div>
          <div className="xl:ms-auto flex flex-wrap items-center gap-2">
            {FILTERS.filter(([t]) => !(isClient && t === 'task')).map(([t, l]) => (
              <button key={t} onClick={() => toggleType(t)} className={clsx('h-8 px-3 rounded-lg text-[12.5px] font-semibold border transition', types.has(t) ? 'bg-brand-soft text-brand-ink border-transparent' : 'border-line text-ink-3')}>{$t(l)}</button>
            ))}
            {o.campaigns?.length > 0 && <Select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} options={o.campaigns} placeholder={$t("All campaigns")} className="w-44" />}
            {o.users?.length > 0 && <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} options={o.users} placeholder={$t("All employees")} className="w-40" />}
            <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'month', label: $t("Month") }, { value: 'week', label: $t("Week") }, { value: 'day', label: $t("Day") }]} />
          </div>
        </div>
        {error ? <ErrorState message={error} onRetry={reload} /> : view === 'day' ? (
          <div className="p-5 min-h-[400px]">
            {!(byDay.get(cursor.format('YYYY-MM-DD')) ?? []).length ? <p className="text-center text-ink-3 py-16">{$t("Nothing scheduled for this day.")}</p> : (
              <div className="space-y-2 max-w-2xl">{byDay.get(cursor.format('YYYY-MM-DD')).map((i) => <Chip key={i.id} item={i} onClick={open} full />)}</div>
            )}
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-7 border-b border-line">{[0, 1, 2, 3, 4, 5, 6].map((i) => dayjs().day(i).format('ddd')).map((d) => <div key={d} className="px-2 py-2 text-[11px] font-bold uppercase tracking-wider text-ink-3 text-center">{d}</div>)}</div>
            <div className="grid grid-cols-7">
              {days.map((d) => {
                const items = byDay.get(d.format('YYYY-MM-DD')) ?? [];
                const other = view === 'month' && d.month() !== cursor.month();
                const today = d.isSame(dayjs(), 'day');
                const max = view === 'week' ? 12 : 3;
                return (
                  <div key={d.toString()} className={clsx('border-b border-e border-line p-1.5 group', view === 'week' ? 'min-h-[420px]' : 'min-h-[118px]', other && 'bg-surface-2/60')} onDoubleClick={() => !isClient && setEventModal({ date: d.toDate() })}>
                    <div className="flex items-center justify-between mb-1">
                      <button onClick={() => { setCursor(d); setView('day'); }} className={clsx('grid place-items-center size-7 rounded-full text-[12.5px] font-semibold', today ? 'bg-brand text-on-brand' : other ? 'text-ink-3' : 'text-ink-2 hover:bg-surface-3')}>{d.date()}</button>
                      {!isClient && <button onClick={() => setEventModal({ date: d.toDate() })} className="opacity-0 group-hover:opacity-100 text-ink-3 hover:text-brand" aria-label={$t('Add event on {date}', { date: d.format('MMM D') })}><Plus className="size-4" /></button>}
                    </div>
                    <div className="space-y-1">
                      {items.slice(0, max).map((i) => <Chip key={i.id} item={i} onClick={open} />)}
                      {items.length > max && <button onClick={() => { setCursor(d); setView('day'); }} className="text-[11px] font-semibold text-brand px-1.5">+{items.length - max}{' '}{$t("more")}</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-4 p-4 text-[12px] text-ink-3">{Object.entries(KINDS).map(([k, v]) => <span key={k} className="inline-flex items-center gap-1.5"><v.icon className="size-3.5" />{$t(v.label)}</span>)}</div>
      </Card>

      <Modal open={!!selected} onClose={() => setSelected(null)} size="sm" title={selected?.title ?? ''} subtitle={selected && `${$t(KINDS[selected.kind].label)} · ${date(selected.date)}`}
        footer={selected && (
          <>
            {selected.kind === 'event' && !isClient && (
              <>
                <Button variant="danger-ghost" icon={Trash2} onClick={() => confirm({ title: $t("Delete event?"), description: selected.title, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/calendar/events/${selected.eventId}`); toast.success($t("Event deleted")); setSelected(null); reload(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } } })}>{$t("Delete")}</Button>
                <Button variant="secondary" icon={Pencil} onClick={() => { setEventModal(selected); setSelected(null); }}>{$t("Edit")}</Button>
              </>
            )}
            {selected.link && <Button onClick={() => { nav(isClient && selected.campaignId ? `/portal/campaigns/${selected.campaignId}` : selected.link); }}>{$t("Open")}</Button>}
          </>
        )}
      >
        {selected && (
          <div className="space-y-2 text-[13.5px]">
            {selected.status && <div className="flex items-center gap-2"><span className="text-ink-3 w-24">{$t("Status")}</span><Badge value={selected.status} /></div>}
            {selected.priority && <div className="flex items-center gap-2"><span className="text-ink-3 w-24">{$t("Priority")}</span><Badge value={selected.priority} /></div>}
            {selected.assignee && <div className="flex gap-2"><span className="text-ink-3 w-24">{$t("Assignee")}</span>{selected.assignee}</div>}
            {selected.platform && <div className="flex gap-2"><span className="text-ink-3 w-24">{$t("Platform")}</span>{humanize(selected.platform)}</div>}
            {selected.campaign && <div className="flex gap-2"><span className="text-ink-3 w-24">{$t("Campaign")}</span>{selected.campaign.name}</div>}
            {selected.description && <p className="text-ink-2 pt-2 whitespace-pre-wrap">{selected.description}</p>}
          </div>
        )}
      </Modal>
      <EventFormModal open={!!eventModal} record={eventModal?.eventId ? eventModal : null} date={eventModal?.date} onClose={() => setEventModal(null)} onSaved={reload} />
      {dialog}
    </div>
  );
}
