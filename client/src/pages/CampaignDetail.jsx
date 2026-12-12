import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Pencil, Copy, Trash2, FileText, LayoutDashboard, BarChart3, Users2, Wallet, UserCog, PenTool, ListChecks, CalendarRange, History, MoreHorizontal, Building2, CalendarDays, Sparkles } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, download, errorMessage } from '../lib/api';
import { money, date, humanize, daysUntil, pct } from '../lib/format';
import { CAMPAIGN_STATUSES } from '../lib/constants';
import { Card, Badge, Progress, Button, Tabs, Menu, PageSkeleton, ErrorState, Select, AvatarStack, budgetTone } from '../components/ui';
import { CampaignFormModal } from '../components/forms/entityForms';
import { useCampaignActions } from './Campaigns';
import { OverviewTab, PerformanceTab, AudienceTab, BudgetTab, TeamTab, ContentTab, TasksTab, TimelineTab } from './campaign/Tabs';
import { t as $t } from '../i18n';


export default function CampaignDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { can } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'overview';
  const { data: c, loading, error, reload } = useApi(`/campaigns/${id}`);
  const [editing, setEditing] = useState(false);
  const { duplicate, remove, dialog } = useCampaignActions();
  useEffect(() => { const h = () => reload(); window.addEventListener('campaign:refresh', h); return () => window.removeEventListener('campaign:refresh', h); }, [reload]);

  if (loading && !c) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const setStatus = async (status) => {
    try { await api.patch(`/campaigns/${c.id}`, { status }); toast.success($t("Status updated"), humanize(status)); reload(); } catch (e) { toast.error($t("Could not update"), errorMessage(e)); }
  };
  const days = daysUntil(c.endDate);
  const tabs = [
    { value: 'overview', label: $t("Overview"), icon: LayoutDashboard },
    { value: 'performance', label: $t("Performance"), icon: BarChart3 },
    { value: 'audience', label: $t("Audience"), icon: Users2, count: c.audiences?.length },
    !c.budgetHidden && { value: 'budget', label: $t("Budget"), icon: Wallet },
    { value: 'team', label: $t("Team"), icon: UserCog, count: c.assignees?.length },
    { value: 'content', label: $t("Content"), icon: PenTool, count: c._count.contents },
    { value: 'tasks', label: $t("Tasks"), icon: ListChecks, count: c._count.tasks },
    { value: 'timeline', label: $t("Timeline"), icon: CalendarRange },
    { value: 'activity', label: $t("Activity"), icon: History },
  ].filter(Boolean);
  const Tab = { overview: OverviewTab, performance: PerformanceTab, audience: AudienceTab, budget: BudgetTab, team: TeamTab, content: ContentTab, tasks: TasksTab, timeline: TimelineTab, activity: (p) => <TimelineTab {...p} activityOnly /> }[tab] ?? OverviewTab;

  return (
    <div className="animate-fade space-y-5">
      <Card className="relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-500 via-violet-500 to-teal-500" />
        <div className="flex flex-col xl:flex-row xl:items-start gap-5">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <Badge value={c.status} />
              <Badge tone="slate" dot={false}>{humanize(c.type)}</Badge>
              <Badge tone="slate" dot={false}>{humanize(c.platform)}</Badge>
              {c.externalSource && <Badge tone="emerald">{$t("Synced from")}{' '}{humanize(c.externalSource)}</Badge>}
              {c.clientVisible && <Badge tone="teal">{$t("Shared with client")}</Badge>}
            </div>
            <h1 className="text-[24px] md:text-[28px] font-extrabold tracking-tight leading-tight">{c.name}</h1>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
              <span className="inline-flex items-center gap-1.5"><Building2 className="size-4 text-ink-3" />{c.client?.name ?? $t("Internal campaign")}</span>
              <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4 text-ink-3" />{date(c.startDate)} → {date(c.endDate)}{days != null && days >= 0 && ['ACTIVE', 'PLANNED'].includes(c.status) && <b className="ms-1 text-ink">· {days}{' '}{$t("days left")}</b>}</span>
              <span className="inline-flex items-center gap-1.5">{$t("Campaign #")}{c.id}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {c.permissions.edit && <Select value={c.status} onChange={(e) => setStatus(e.target.value)} options={CAMPAIGN_STATUSES} className="w-36" aria-label={$t("Change status")} />}
            {c.permissions.edit && <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>{$t("Edit")}</Button>}
            <Menu trigger={<Button variant="secondary" icon={MoreHorizontal} aria-label={$t("More actions")} />} items={[
              { label: $t("Export PDF"), icon: FileText, onClick: () => download(`/io/campaign/${c.id}/pdf`).catch((e) => toast.error($t("Export failed"), errorMessage(e))) },
              { label: $t("Ask AI about this campaign"), icon: Sparkles, onClick: () => nav(`/assistant?prompt=${encodeURIComponent(`Analyse campaign #${c.id} "${c.name}" and suggest improvements.`)}`), hidden: !can('use_ai_assistant') },
              { label: $t("Duplicate"), icon: Copy, onClick: () => duplicate(c), hidden: !can('create_campaigns') },
              { divider: true, hidden: !c.permissions.delete },
              { label: $t("Delete campaign"), icon: Trash2, danger: true, hidden: !c.permissions.delete, onClick: () => remove(c, () => nav('/campaigns')) },
            ]} />
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl bg-surface-2 border border-line p-3.5"><div className="text-[12px] text-ink-3 font-semibold mb-2">{$t("Progress")}</div><Progress value={c.progress} showLabel /></div>
          {!c.budgetHidden ? (
            <>
              <div className="rounded-xl bg-surface-2 border border-line p-3.5"><div className="text-[12px] text-ink-3 font-semibold">{$t("Budget")}</div><div className="text-lg font-extrabold tabular-nums">{money(c.budget)}</div></div>
              <div className="rounded-xl bg-surface-2 border border-line p-3.5"><div className="text-[12px] text-ink-3 font-semibold">{$t("Spent ·")}{' '}{pct(c.utilization, 0)}</div><div className="text-lg font-extrabold tabular-nums">{money(c.spent)}</div><Progress className="mt-1.5" value={c.utilization} tone={budgetTone(c.budgetState)} /></div>
              <div className="rounded-xl bg-surface-2 border border-line p-3.5"><div className="text-[12px] text-ink-3 font-semibold">{$t("Remaining")}</div><div className={`text-lg font-extrabold tabular-nums ${c.remaining < 0 ? 'text-rose-500' : ''}`}>{money(c.remaining)}</div></div>
            </>
          ) : <div className="rounded-xl bg-surface-2 border border-line p-3.5 sm:col-span-1 xl:col-span-3 text-[13px] text-ink-3 grid place-items-center">{$t("Budget details are not shared with you.")}</div>}
        </div>
        {c.assignees?.length > 0 && <div className="mt-4 flex items-center gap-3 text-[12.5px] text-ink-3"><AvatarStack users={c.assignees} max={6} />{c.assignees.length}{' '}{$t("assigned")}</div>}
      </Card>
      <Tabs tabs={tabs} value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} />
      <div key={tab} className="animate-fade"><Tab c={c} reload={reload} /></div>
      <CampaignFormModal open={editing} record={c} onClose={() => setEditing(false)} onSaved={reload} />
      {dialog}
    </div>
  );
}
