/**
 * Form definitions for every entity, consumed by <FormModal>. Keeping them in
 * one place means create/edit dialogs are consistent everywhere they appear.
 */
import { Megaphone, Users2, Building2, ListChecks, Receipt, PenTool, CalendarPlus, UserPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { FormModal } from './FormModal';
import { api } from '../../lib/api';
import { toInputDate } from '../../lib/format';
import { useOptions, invalidateOptions } from '../../hooks/useOptions';
import { useAuth } from '../../context/AuthContext';
import { CAMPAIGN_TYPES, CAMPAIGN_STATUSES, PLATFORMS, SEGMENTS, CLIENT_STATUSES, TASK_STATUSES, PRIORITIES, EXPENSE_CATEGORIES, CONTENT_TYPES, CONTENT_STATUSES, EVENT_TYPES, ROLES } from '../../lib/constants';
import { t as $t } from '../../i18n';


const dateOrder = (startKey, endKey) => (v, ctx) => {
  if (v[startKey] && v[endKey] && v[endKey] < v[startKey]) ctx.addIssue({ code: 'custom', path: [endKey], message: 'Must be on or after the start date' });
};
const save = (base, record, payload) => (record?.id ? api.patch(`${base}/${record.id}`, payload) : api.post(base, payload)).then((r) => r.data);

export function CampaignFormModal({ open, onClose, record, onSaved }) {
  const { can, isManager } = useAuth();
  const o = useOptions(['clients', 'teams', 'users', 'audiences']);
  const fields = [
    { name: 'name', label: $t("Campaign name"), required: true, span: 2, placeholder: $t("e.g. Spring Collection Launch") },
    { name: 'type', label: $t("Type"), type: 'select', options: CAMPAIGN_TYPES, required: true },
    { name: 'status', label: $t("Status"), type: 'select', options: CAMPAIGN_STATUSES, required: true },
    { name: 'platform', label: $t("Platform"), type: 'select', options: PLATFORMS, required: true },
    { name: 'clientId', label: $t("Client"), type: 'select', options: o.clients ?? [], numeric: true },
    { name: 'objective', label: $t("Objective"), span: 2, placeholder: $t("What should this campaign achieve?") },
    { name: 'description', advanced: true, label: $t("Description"), type: 'textarea' },
    { name: 'startDate', label: $t("Start date"), type: 'date' },
    { name: 'endDate', label: $t("End date"), type: 'date' },
    { name: 'budget', label: $t("Budget"), type: 'money', min: 0, hidden: !can('manage_budgets') },
    { name: 'progress', advanced: true, label: $t("Progress %"), type: 'number', min: 0, max: 100 },
    { name: 'teamId', advanced: true, label: $t("Team"), type: 'select', options: o.teams ?? [], numeric: true },
    { name: 'targetAudienceNote', advanced: true, label: $t("Target audience (summary)"), placeholder: $t("e.g. Urban professionals 25–40") },
    { name: 'expectedResults', advanced: true, label: $t("Expected results"), type: 'textarea', rows: 2 },
    { name: 'notes', advanced: true, label: $t("Internal notes"), type: 'textarea', rows: 2, hint: $t("Never shown to clients") },
    { name: 'assigneeIds', advanced: true, label: $t("Assigned employees"), type: 'multi', options: o.users ?? [], hidden: !can('assign_campaigns') || !!record?.id },
    { name: 'audienceIds', advanced: true, label: $t("Audiences"), type: 'multi', options: o.audiences ?? [], hidden: !can('view_audiences') || !!record?.id },
    { name: 'clientVisible', advanced: true, label: $t("Visible in client portal"), type: 'toggle', hint: $t("The linked client can see this campaign, its progress and approved content."), hidden: !isManager },
    { name: 'budgetVisibleToClient', advanced: true, label: $t("Share budget with client"), type: 'toggle', hint: $t("Shows budget and spending to the client."), hidden: !isManager },
  ];
  const r = record ?? {};
  const defaults = {
    name: r.name ?? '', type: r.type ?? 'SOCIAL_MEDIA', status: r.status ?? 'DRAFT', platform: r.platform ?? 'INSTAGRAM', clientId: r.client?.id ?? r.clientId ?? '',
    objective: r.objective ?? '', description: r.description ?? '', startDate: toInputDate(r.startDate), endDate: toInputDate(r.endDate), budget: r.budget ?? '', progress: r.progress ?? 0,
    teamId: r.team?.id ?? r.teamId ?? '', targetAudienceNote: r.targetAudienceNote ?? '', expectedResults: r.expectedResults ?? '', notes: r.notes ?? '',
    assigneeIds: [], audienceIds: [], clientVisible: r.clientVisible ?? false, budgetVisibleToClient: r.budgetVisibleToClient ?? false,
  };
  return (
    <FormModal open={open} onClose={onClose} icon={Megaphone} title={record?.id ? $t("Edit campaign") : $t("New campaign")} subtitle={record?.id ? record.name : $t("Plan a new campaign — you can refine everything later.")}
      fields={fields} defaultValues={defaults} refine={dateOrder('startDate', 'endDate')} successMessage={record?.id ? $t("Campaign updated") : $t("Campaign created")}
      onSubmit={async (p) => { const out = await save('/campaigns', record, p); invalidateOptions('campaigns'); onSaved?.(out); }} />
  );
}

export function AudienceFormModal({ open, onClose, record, onSaved }) {
  const o = useOptions(['clients']);
  const fields = [
    { name: 'name', label: $t("Audience name"), required: true, span: 2 },
    { name: 'segmentType', label: $t("Segment type"), type: 'select', options: SEGMENTS, required: true },
    { name: 'platform', label: $t("Platform"), type: 'select', options: PLATFORMS },
    { name: 'ageMin', label: $t("Age from"), type: 'number', min: 0, max: 120 },
    { name: 'ageMax', label: $t("Age to"), type: 'number', min: 0, max: 120 },
    { name: 'location', label: $t("Geographic location"), placeholder: $t("e.g. California, US") },
    { name: 'estimatedSize', label: $t("Estimated size"), type: 'number', min: 0 },
    { name: 'customerCategory', label: $t("Customer category") },
    { name: 'clientId', label: $t("Related client"), type: 'select', options: o.clients ?? [], numeric: true },
    { name: 'interests', label: $t("Interests"), type: 'textarea', rows: 2, placeholder: $t("Comma-separated, e.g. fitness, healthy food") },
    { name: 'behaviors', label: $t("Behaviors"), type: 'textarea', rows: 2 },
    { name: 'description', label: $t("Description"), type: 'textarea', rows: 2 },
    { name: 'notes', label: $t("Notes"), type: 'textarea', rows: 2 },
  ];
  const r = record ?? {};
  const d = Object.fromEntries(fields.map((f) => [f.name, r[f.name] ?? (f.name === 'segmentType' ? 'CUSTOM' : '')]));
  d.clientId = r.client?.id ?? r.clientId ?? '';
  return (
    <FormModal open={open} onClose={onClose} icon={Users2} title={record?.id ? $t("Edit audience") : $t("New audience")} fields={fields} defaultValues={d} successMessage={$t("Audience saved")}
      refine={(v, ctx) => { if (v.ageMin !== '' && v.ageMax !== '' && v.ageMin != null && v.ageMax != null && Number(v.ageMax) < Number(v.ageMin)) ctx.addIssue({ code: 'custom', path: ['ageMax'], message: 'Must be ≥ age from' }); }}
      onSubmit={async (p) => { const out = await save('/audiences', record, p); invalidateOptions('audiences'); onSaved?.(out); }} />
  );
}

export function ClientFormModal({ open, onClose, record, onSaved }) {
  const fields = [
    { name: 'name', label: $t("Client name"), required: true },
    { name: 'companyName', label: $t("Company name") },
    { name: 'email', label: $t("Email"), type: 'email' },
    { name: 'phone', label: $t("Phone") },
    { name: 'industry', label: $t("Industry") },
    { name: 'status', label: $t("Status"), type: 'select', options: CLIENT_STATUSES, required: true },
    { name: 'website', label: $t("Website"), type: 'url', placeholder: $t("https://") },
    { name: 'address', label: $t("Address") },
    { name: 'notes', label: $t("Notes"), type: 'textarea' },
  ];
  const r = record ?? {};
  const d = Object.fromEntries(fields.map((f) => [f.name, r[f.name] ?? (f.name === 'status' ? 'ACTIVE' : '')]));
  return <FormModal open={open} onClose={onClose} icon={Building2} title={record?.id ? $t("Edit client") : $t("New client")} fields={fields} defaultValues={d} successMessage={$t("Client saved")} onSubmit={async (p) => { const out = await save('/clients', record, p); invalidateOptions('clients'); onSaved?.(out); }} />;
}

export function TaskFormModal({ open, onClose, record, onSaved, defaults: preset = {} }) {
  const { can } = useAuth();
  const o = useOptions(['campaigns', 'users']);
  const limited = !can('manage_tasks');
  const fields = [
    { name: 'title', label: $t("Task name"), required: true, span: 2, readOnly: limited && !!record?.id },
    { name: 'campaignId', label: $t("Campaign"), type: 'select', options: o.campaigns ?? [], numeric: true, hidden: limited },
    { name: 'assigneeId', label: $t("Assignee"), type: 'select', options: o.users ?? [], numeric: true, hidden: limited },
    { name: 'priority', label: $t("Priority"), type: 'select', options: PRIORITIES, required: true, hidden: limited },
    { name: 'status', label: $t("Status"), type: 'select', options: TASK_STATUSES, required: true },
    { name: 'dueDate', label: $t("Due date"), type: 'date', hidden: limited },
    { name: 'description', label: $t("Description"), type: 'textarea', rows: 4 },
  ];
  const r = { ...preset, ...(record ?? {}) };
  const d = { title: r.title ?? '', campaignId: r.campaign?.id ?? r.campaignId ?? '', assigneeId: r.assignee?.id ?? r.assigneeId ?? '', priority: r.priority ?? 'MEDIUM', status: r.status ?? 'TODO', dueDate: toInputDate(r.dueDate), description: r.description ?? '' };
  return <FormModal open={open} onClose={onClose} icon={ListChecks} size="md" title={record?.id ? $t("Edit task") : $t("New task")} fields={fields} defaultValues={d} successMessage={$t("Task saved")} onSubmit={async (p) => onSaved?.(await save('/tasks', record, p))} />;
}

export function ExpenseFormModal({ open, onClose, record, onSaved, campaignId, showBudgetLink }) {
  const navigate = useNavigate();
  const o = useOptions(['campaigns']);
  const fields = [
    { name: 'campaignId', label: $t("Campaign"), type: 'select', options: o.campaigns ?? [], numeric: true, required: true, span: 2 },
    { name: 'amount', label: $t("Amount"), type: 'money', min: 0.01, required: true },
    { name: 'date', label: $t("Date"), type: 'date', required: true },
    { name: 'category', label: $t("Category"), type: 'select', options: EXPENSE_CATEGORIES, required: true },
    { name: 'vendor', label: $t("Vendor") },
    { name: 'description', label: $t("Description"), span: 2 },
    { name: 'notes', label: $t("Notes"), type: 'textarea', rows: 2 },
  ];
  const r = record ?? {};
  const d = { campaignId: r.campaign?.id ?? r.campaignId ?? campaignId ?? '', amount: r.amount ?? '', date: toInputDate(r.date ?? new Date()), category: r.category ?? 'ADVERTISING', vendor: r.vendor ?? '', description: r.description ?? '', notes: r.notes ?? '' };
  return <FormModal open={open} onClose={onClose} icon={Receipt} size="md" title={record?.id ? $t("Edit expense") : $t("Record expense")} fields={fields} defaultValues={d} successMessage={$t("Expense saved")}
    successAction={showBudgetLink ? (out) => out?.campaignId && { label: $t('View budget'), onClick: () => navigate(`/campaigns/${out.campaignId}?tab=budget`) } : undefined}
    onSubmit={async (p) => { const out = await save('/budget/expenses', record, p); onSaved?.(out); return out; }} />;
}

export function ContentFormModal({ open, onClose, record, onSaved, defaults: preset = {} }) {
  const o = useOptions(['campaigns', 'users']);
  const fields = [
    { name: 'title', label: $t("Title"), required: true, span: 2 },
    { name: 'type', label: $t("Type"), type: 'select', options: CONTENT_TYPES, required: true },
    { name: 'status', label: $t("Status"), type: 'select', options: CONTENT_STATUSES, required: true },
    { name: 'platform', label: $t("Platform"), type: 'select', options: PLATFORMS },
    { name: 'publishDate', label: $t("Publishing date"), type: 'date' },
    { name: 'campaignId', label: $t("Campaign"), type: 'select', options: o.campaigns ?? [], numeric: true },
    { name: 'assigneeId', label: $t("Assigned to"), type: 'select', options: o.users ?? [], numeric: true },
    { name: 'caption', label: $t("Caption / copy"), type: 'textarea', rows: 4 },
    { name: 'description', label: $t("Brief / description"), type: 'textarea', rows: 3 },
  ];
  const r = { ...preset, ...(record ?? {}) };
  const d = { title: r.title ?? '', type: r.type ?? 'POST', status: r.status ?? 'IDEA', platform: r.platform ?? '', publishDate: toInputDate(r.publishDate), campaignId: r.campaign?.id ?? r.campaignId ?? '', assigneeId: r.assignee?.id ?? r.assigneeId ?? '', caption: r.caption ?? '', description: r.description ?? '' };
  return <FormModal open={open} onClose={onClose} icon={PenTool} title={record?.id ? $t("Edit content") : $t("New content")} fields={fields} defaultValues={d} successMessage={$t("Content saved")} onSubmit={async (p) => onSaved?.(await save('/content', record, p))} />;
}

export function EventFormModal({ open, onClose, record, onSaved, date }) {
  const o = useOptions(['campaigns']);
  const fields = [
    { name: 'title', label: $t("Title"), required: true, span: 2 },
    { name: 'type', label: $t("Type"), type: 'select', options: EVENT_TYPES, required: true },
    { name: 'startAt', label: $t("Date"), type: 'date', required: true },
    { name: 'campaignId', label: $t("Campaign"), type: 'select', options: o.campaigns ?? [], numeric: true, span: 2 },
    { name: 'description', label: $t("Description"), type: 'textarea', rows: 3 },
  ];
  const r = record ?? {};
  const d = { title: r.title ?? '', type: r.status ?? r.type ?? 'EVENT', startAt: toInputDate(r.date ?? r.startAt ?? date ?? new Date()), campaignId: r.campaignId ?? '', description: r.description ?? '' };
  return (
    <FormModal open={open} onClose={onClose} icon={CalendarPlus} size="md" title={r.eventId ? $t("Edit event") : $t("New event")} fields={fields} defaultValues={d} successMessage={$t("Event saved")}
      onSubmit={async (p) => { const body = { ...p, allDay: true }; onSaved?.((r.eventId ? await api.patch(`/calendar/events/${r.eventId}`, body) : await api.post('/calendar/events', body)).data); }} />
  );
}

export function EmployeeFormModal({ open, onClose, record, onSaved }) {
  const { user } = useAuth();
  const o = useOptions(['clients']);
  const roles = ROLES.filter((r) => user.role === 'ADMIN' || r.value !== 'ADMIN');
  const fields = [
    { name: 'fullName', label: $t("Full name"), required: true },
    { name: 'email', label: $t("Email"), type: 'email', required: true },
    { name: 'username', label: $t("Username"), required: true, hint: $t("Letters, numbers, dots, dashes") },
    { name: 'phone', label: $t("Phone") },
    { name: 'jobTitle', label: $t("Job title") },
    { name: 'department', label: $t("Department") },
    { name: 'role', label: $t("Role"), type: 'select', options: roles, required: true, readOnly: record?.id === user.id },
    { name: 'clientId', label: $t("Client (for portal accounts)"), type: 'select', options: o.clients ?? [], numeric: true, hint: $t("Required for the Client role") },
    { name: 'joinedAt', label: $t("Joining date"), type: 'date' },
    { name: 'password', label: record?.id ? $t("Reset password (optional)") : $t("Initial password"), type: 'password', required: !record?.id, hint: $t("Share it securely; the user can change it in Settings.") },
    { name: 'isActive', label: $t("Account active"), type: 'toggle', hint: $t("Inactive accounts cannot sign in."), hidden: record?.id === user.id },
  ];
  const r = record ?? {};
  const d = { fullName: r.fullName ?? '', email: r.email ?? '', username: r.username ?? '', phone: r.phone ?? '', jobTitle: r.jobTitle ?? '', department: r.department ?? '', role: r.role?.key ?? 'EMPLOYEE', clientId: r.clientId ?? '', joinedAt: toInputDate(r.joinedAt ?? new Date()), password: '', isActive: r.isActive ?? true };
  return (
    <FormModal open={open} onClose={onClose} icon={UserPlus} title={record?.id ? $t("Edit account") : $t("New account")} fields={fields} defaultValues={d} successMessage={$t("Account saved")}
      refine={(v, ctx) => { if (v.role === 'CLIENT' && !v.clientId) ctx.addIssue({ code: 'custom', path: ['clientId'], message: 'Select the client this account belongs to' }); }}
      onSubmit={async (p) => { if (p.role === record?.role?.key) delete p.role; onSaved?.(await save('/users', record, p)); invalidateOptions('users'); }} />
  );
}
