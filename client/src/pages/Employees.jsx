import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, UserCog, Users, MoreHorizontal, Pencil, Trash2, Power, Send, Crown } from 'lucide-react';
import { InviteModal, TeamAccessPanel } from '../components/team/TeamAccess';
import { useApi, useDebounce, useListState } from '../hooks/useApi';
import { useOptions, invalidateOptions } from '../hooks/useOptions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { ago, date, humanize, employeeNo } from '../lib/format';
import { ROLES } from '../lib/constants';
import { PageHeader, Button, Card, Badge, Avatar, AvatarStack, Select, SearchInput, Tabs, ErrorState, EmptyState, Menu, IconButton, useConfirm, SkeletonCards } from '../components/ui';
import { DataTable, Pagination, FilterBar } from '../components/data/DataTable';
import { EmployeeFormModal } from '../components/forms/entityForms';
import { FormModal } from '../components/forms/FormModal';
import { ExportMenu } from '../components/io/ExportMenu';
import { t as $t } from '../i18n';


function TeamsPanel() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/teams');
  const o = useOptions(['users']);
  const [modal, setModal] = useState(null);
  const [confirm, dialog] = useConfirm();
  const fields = [
    { name: 'name', label: $t("Team name"), required: true },
    { name: 'color', label: $t("Color (hex)"), placeholder: '#6366f1' },
    { name: 'leadId', label: $t("Team lead"), type: 'select', options: o.users ?? [], numeric: true },
    { name: 'description', label: $t("Description") },
    { name: 'memberIds', label: $t("Members"), type: 'multi', options: o.users ?? [] },
  ];
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="p-4">
      <div className="flex justify-end mb-4"><Button icon={Plus} onClick={() => setModal({})}>{$t("New team")}</Button></div>
      {loading && !data ? <SkeletonCards count={3} h="h-40" className="grid gap-4 md:grid-cols-3" /> : !data.items.length ? <EmptyState icon={Users} title={$t("No teams yet")} /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.items.map((t) => (
            <div key={t.id} className="card p-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3"><span className="size-10 rounded-xl" style={{ background: t.color ?? '#6366f1' }} /><div><div className="font-bold">{t.name}</div><div className="text-[12px] text-ink-3">{t.members.length}{' '}{$t("members ·")}{' '}{t._count.campaigns}{' '}{$t("campaigns")}</div></div></div>
                <Menu trigger={<IconButton size="sm" icon={MoreHorizontal} label={$t("Team actions")} />} items={[
                  { label: $t("Edit"), icon: Pencil, onClick: () => setModal(t) },
                  { label: $t("Delete"), icon: Trash2, danger: true, onClick: () => confirm({ title: $t("Delete team?"), description: `“${t.name}” will be deleted. Campaigns keep their members but lose the team link.`, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/teams/${t.id}`); reload(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } } }) },
                ]} />
              </div>
              {t.description && <p className="mt-3 text-[13px] text-ink-2">{t.description}</p>}
              <div className="mt-4 flex items-center justify-between"><AvatarStack users={t.members} max={6} />{t.lead && <span className="text-[12px] text-ink-3">{$t("Lead:")}{' '}<b className="text-ink-2">{t.lead.fullName}</b></span>}</div>
            </div>
          ))}
        </div>
      )}
      <FormModal open={!!modal} onClose={() => setModal(null)} title={modal?.id ? $t("Edit team") : $t("New team")} icon={Users} fields={fields} size="md" successMessage={$t("Team saved")}
        defaultValues={{ name: modal?.name ?? '', color: modal?.color ?? '', leadId: modal?.lead?.id ?? '', description: modal?.description ?? '', memberIds: modal?.members?.map((m) => m.id) ?? [] }}
        onSubmit={async (p) => { modal?.id ? await api.patch(`/teams/${modal.id}`, p) : await api.post('/teams', p); invalidateOptions('teams'); reload(); }} />
      {dialog}
    </div>
  );
}

export default function Employees() {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'people';
  const [s, set] = useListState({ role: '', status: '', sortBy: 'fullName', sortDir: 'asc' });
  const search = useDebounce(s.search);
  const { data, loading, error, reload } = useApi(tab === 'teams' ? null : '/users', { ...s, search, role: tab === 'clients' ? 'CLIENT' : s.role });
  const [modal, setModal] = useState(null);
  const [inviting, setInviting] = useState(() => params.get('invite') === '1');
  const [accessKey, setAccessKey] = useState(0);
  const [confirm, dialog] = useConfirm();
  const ownerId = user.company?.ownerId;

  const toggleActive = async (u) => {
    try { await api.patch(`/users/${u.id}`, { isActive: !u.isActive }); toast.success($t(u.signupPending ? 'Account approved' : u.isActive ? 'Account deactivated' : 'Account activated'), u.fullName); reload(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); }
  };
  const actions = (u) => (
    <span onClick={(e) => e.stopPropagation()}>
      <Menu trigger={<IconButton size="sm" icon={MoreHorizontal} label={$t("Account actions")} />} items={[
        { label: $t("Edit"), icon: Pencil, onClick: () => setModal(u) },
        { label: u.signupPending ? $t("Approve") : u.isActive ? $t("Deactivate") : $t("Activate"), icon: Power, onClick: () => toggleActive(u), hidden: u.id === user.id || u.id === ownerId },
        { divider: true, hidden: u.id === user.id || u.id === ownerId },
        { label: $t("Delete account"), icon: Trash2, danger: true, hidden: u.id === user.id || u.id === ownerId, onClick: () => confirm({ title: $t("Delete account?"), description: `${u.fullName}'s account will be permanently deleted. Their tasks become unassigned. Consider deactivating instead.`, confirmLabel: $t("Delete"), onConfirm: async () => { try { await api.delete(`/users/${u.id}`); toast.success($t("Account deleted")); invalidateOptions('users'); reload(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } } }) },
      ]} />
    </span>
  );

  return (
    <div className="animate-fade">
      <PageHeader title={$t("Employees & Teams")} subtitle={$t("Accounts, roles, permissions, teams and workload.")} actions={<>
        <ExportMenu url="/io/export/employees" />
        <Button variant="secondary" icon={Plus} onClick={() => setModal({})}>{$t("New account")}</Button>
        <Button icon={Send} onClick={() => setInviting(true)}>{$t("Invite")}</Button>
      </>} />
      {tab === 'people' && <TeamAccessPanel refreshKey={accessKey} />}
      <Card padded={false}>
        <Tabs className="px-3" tabs={[{ value: 'people', label: $t("Employees"), icon: UserCog }, { value: 'teams', label: $t("Teams"), icon: Users }, { value: 'clients', label: $t("Client portal users") }]} value={tab} onChange={(v) => setParams({ tab: v })} />
        {tab === 'teams' ? <TeamsPanel /> : (
          <>
            <FilterBar>
              <SearchInput value={s.search} onChange={(v) => set({ search: v })} placeholder={$t("Search people…")} className="flex-1 min-w-[220px]" />
              {tab === 'people' && <Select value={s.role} onChange={(e) => set({ role: e.target.value })} options={ROLES.filter((r) => r.value !== 'CLIENT')} placeholder={$t("All roles")} />}
              <Select value={s.status} onChange={(e) => set({ status: e.target.value })} options={[{ value: 'active', label: $t('Active') }, { value: 'inactive', label: $t('Inactive') }, { value: 'pending', label: $t('Pending approval') }]} placeholder={$t("Any status")} />
            </FilterBar>
            {error ? <ErrorState message={error} onRetry={reload} /> : (
              <DataTable rows={data?.items} loading={loading} sort={s} onSort={(sortBy, sortDir) => set({ sortBy, sortDir })} onRowClick={(u) => nav(`/employees/${u.id}`)} empty={{ icon: UserCog, title: $t("No accounts found") }} columns={[
                { key: 'fullName', header: $t("Name"), sortable: true, render: (u) => <div className="flex items-center gap-3"><Avatar user={u} size={34} /><div><div className="font-semibold flex items-center gap-1.5">{u.fullName}{u.id === ownerId && <Crown className="size-3.5 text-amber-500" aria-label={$t('Company owner')} />}</div><div className="text-[12px] text-ink-3">{u.email}</div></div></div> },
                ...(tab === 'people' ? [{ key: 'employeeNo', header: $t("Staff no."), sortable: true, hide: 'md', render: (u) => <span className="font-mono text-[12.5px] text-ink-2" dir="ltr">{employeeNo(u.employeeNo)}</span> }] : []),
                { key: 'jobTitle', header: tab === 'clients' ? $t("Client") : $t("Job title"), hide: 'md', render: (u) => (tab === 'clients' ? u.client?.name : u.jobTitle) ?? '—' },
                { key: 'department', header: $t("Department"), sortable: true, hide: 'lg', render: (u) => u.department ?? '—' },
                { key: 'role', header: $t("Role"), render: (u) => (u.id === ownerId ? <Badge tone="amber" dot={false}>{$t('Company owner')}</Badge> : <Badge tone={u.role.key === 'ADMIN' ? 'brand' : u.role.key === 'MANAGER' ? 'teal' : 'slate'} dot={false}>{humanize(u.role.key)}</Badge>) },
                { key: 'workload', header: $t("Workload"), hide: 'lg', render: (u) => <span className="text-[12.5px] text-ink-2">{u._count.assignments}{' '}{$t("campaigns ·")}{' '}{u._count.assignedTasks}{' '}{$t("open tasks")}</span> },
                { key: 'lastLoginAt', header: $t("Last login"), sortable: true, hide: 'xl', render: (u) => <span className="text-ink-3 text-[12.5px]">{u.lastLoginAt ? ago(u.lastLoginAt) : $t("Never")}</span> },
                { key: 'isActive', header: $t("Status"), render: (u) => (u.signupPending ? <span className="flex items-center gap-2"><Badge tone="amber">{$t('Awaiting approval')}</Badge><Button size="xs" variant="soft" onClick={(e) => { e.stopPropagation(); toggleActive(u); }}>{$t('Approve')}</Button></span> : <Badge tone={u.isActive ? 'emerald' : 'slate'}>{$t(u.isActive ? 'Active' : 'Inactive')}</Badge>) },
                { key: 'x', header: '', render: actions, className: 'w-10' },
              ]} />
            )}
            {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} pageSize={data.pageSize} onChange={(page) => set({ page })} />}
          </>
        )}
      </Card>
      <EmployeeFormModal open={!!modal} record={modal?.id ? modal : null} onClose={() => setModal(null)} onSaved={(u) => (modal?.id ? reload() : nav(`/employees/${u.id}`))} />
      <InviteModal open={inviting} onClose={() => setInviting(false)} onInvited={() => setAccessKey((k) => k + 1)} />
      {dialog}
    </div>
  );
}

export { date };
