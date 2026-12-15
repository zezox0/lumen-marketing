import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Languages, User, ShieldCheck, Bell, Palette, Building2, Server, Database, Sun, Moon, Monitor, Upload, Trash2, LogOut, Laptop, CheckCircle2, XCircle, KeyRound, Mail, RotateCcw } from 'lucide-react';
import clsx from 'clsx';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage, fieldErrors } from '../lib/api';
import { ago, dateTime, humanize } from '../lib/format';
import { PageHeader, Card, CardHeader, Button, Field, Input, Toggle, Avatar, Badge, Spinner, ErrorState, IconButton } from '../components/ui';
import { ExportMenu } from '../components/io/ExportMenu';
import { t as $t } from '../i18n';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGES } from '../i18n';


function Section({ title, subtitle, children, icon }) {
  return <Card><CardHeader icon={icon} title={title} subtitle={subtitle} />{children}</Card>;
}

function ProfileTab() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ fullName: user.fullName, phone: '', jobTitle: user.jobTitle ?? '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api.patch('/auth/profile', f); await refresh(); toast.success($t("Profile updated")); } catch (e) { toast.error($t("Could not save"), errorMessage(e)); } finally { setBusy(false); }
  };
  const avatar = async (file) => {
    const fd = new FormData();
    fd.append('avatar', file);
    try { await api.post(`/users/${user.id}/avatar`, fd); await refresh(); toast.success($t("Photo updated")); } catch (e) { toast.error($t("Upload failed"), errorMessage(e)); }
  };
  return (
    <Section title={$t("Your profile")} icon={User}>
      <div className="flex items-center gap-4 mb-6">
        <Avatar user={user} size={64} />
        <div><label className="inline-flex"><span className="cursor-pointer inline-flex items-center gap-2 h-8 px-3 rounded-lg border border-line text-[13px] font-semibold hover:bg-surface-2"><Upload className="size-4" />{$t("Upload photo")}</span><input type="file" accept=".png,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => e.target.files[0] && avatar(e.target.files[0])} /></label><p className="text-[12px] text-ink-3 mt-1">{$t("PNG, JPG or WebP · up to 15 MB")}</p></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 max-w-2xl">
        <Field label={$t("Full name")}><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label={$t("Email")} hint={$t("Ask an administrator to change your email.")}><Input value={user.email} readOnly /></Field>
        <Field label={$t("Job title")}><Input value={f.jobTitle} onChange={(e) => setF({ ...f, jobTitle: e.target.value })} /></Field>
        <Field label={$t("Phone")}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder={$t("Optional")} /></Field>
      </div>
      <Button className="mt-5" loading={busy} onClick={save}>{$t("Save profile")}</Button>
    </Section>
  );
}

/** Two-step verification: after the password, a 6-digit code is emailed at every sign-in. */
function TwoFactorSection() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const on = !!user?.twoFactorEnabled;
  const [password, setPassword] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api.post('/auth/two-factor', { enabled: !on, password });
      setUser({ ...user, twoFactorEnabled: !on });
      setPassword('');
      toast.success(on ? $t('Two-step verification is off') : $t('Two-step verification is on'), on ? undefined : $t('Next time you sign in, we will email you a code.'));
    } catch (e) { setErr(fieldErrors(e).password ?? errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Section title={$t('Two-step verification')} icon={KeyRound} subtitle={$t('After your password, enter a 6-digit code we email you. Recommended for administrators.')}>
      <div className="flex items-center gap-2 mb-4">
        {on ? <Badge tone="emerald">{$t('On')}</Badge> : <Badge tone="slate">{$t('Off')}</Badge>}
        <span className="text-[13px] text-ink-2">{on ? $t('Codes go to {email}', { email: user.email }) : $t('Only your password is needed to sign in.')}</span>
      </div>
      <div className="flex flex-wrap items-end gap-3 max-w-xl">
        <Field label={$t('Current password')} error={err} className="flex-1 min-w-[220px]"><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button variant={on ? 'secondary' : 'primary'} loading={busy} disabled={!password} onClick={save}>{on ? $t('Turn off') : $t('Turn on')}</Button>
      </div>
    </Section>
  );
}

function SecurityTab() {
  const toast = useToast();
  const sessions = useApi('/auth/sessions');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const change = async () => {
    if (pw.newPassword !== pw.confirm) return setErrs({ confirm: 'Passwords do not match' });
    setBusy(true); setErrs({});
    try { await api.post('/auth/change-password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword }); toast.success($t("Password changed"), $t("Other sessions were signed out.")); setPw({ currentPassword: '', newPassword: '', confirm: '' }); sessions.reload(); }
    catch (e) { setErrs(fieldErrors(e)); toast.error($t("Could not change password"), errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <Section title={$t("Change password")} icon={ShieldCheck} subtitle={$t("At least 10 characters with upper and lower case letters and a number.")}>
        <div className="grid gap-4 sm:grid-cols-3 max-w-3xl">
          <Field label={$t("Current password")} error={errs.currentPassword}><Input type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
          <Field label={$t("New password")} error={errs.newPassword}><Input type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
          <Field label={$t("Confirm new password")} error={errs.confirm}><Input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
        </div>
        <Button className="mt-4" loading={busy} disabled={!pw.currentPassword || !pw.newPassword} onClick={change}>{$t("Update password")}</Button>
      </Section>
      <TwoFactorSection />
      <Section title={$t("Active sessions")} icon={Laptop} subtitle={$t("Devices currently signed in to your account. Sessions expire automatically.")}>
        {sessions.loading && !sessions.data ? <Spinner /> : (
          <ul className="divide-y divide-line">{(sessions.data?.items ?? []).map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <Laptop className="size-5 text-ink-3" />
              <div className="flex-1 min-w-0"><div className="text-[13px] font-medium truncate">{s.userAgent ?? $t("Unknown device")}</div><div className="text-[12px] text-ink-3">{s.ip}{' '}{$t("· active")}{' '}{ago(s.lastSeenAt)}{' '}{$t("· signed in")}{' '}{dateTime(s.createdAt)}</div></div>
              {s.current ? <Badge tone="emerald">{$t("This device")}</Badge> : <IconButton size="sm" icon={LogOut} label={$t("Sign out this session")} onClick={async () => { await api.delete(`/auth/sessions/${s.id}`); sessions.reload(); toast.success($t("Session signed out")); }} />}
            </li>
          ))}</ul>
        )}
      </Section>
    </div>
  );
}

function AppearanceTab() {
  const { theme, setTheme } = useTheme();
  const { lang, setLang } = useLanguage();
  return (
    <div className="space-y-4">
    <Section title={$t('Language')} icon={Languages} subtitle={$t('Choose the language of the interface.')}>
      <div className="grid gap-3 sm:grid-cols-2 max-w-xl">
        {LANGUAGES.map((l) => (
          <button key={l.code} onClick={() => setLang(l.code)} lang={l.code} className={clsx('rounded-2xl border-2 p-4 text-start transition flex items-center gap-3', lang === l.code ? 'border-brand bg-brand-soft' : 'border-line hover:border-line-strong')}>
            <span className="grid place-items-center size-10 rounded-xl bg-surface-3 font-extrabold">{l.short}</span>
            <span><span className="block font-semibold">{l.label}</span><span className="block text-[12px] text-ink-3">{l.dir === 'rtl' ? 'RTL' : 'LTR'}</span></span>
          </button>
        ))}
      </div>
    </Section>
    <Section title={$t("Appearance")} icon={Palette} subtitle={$t("Saved to your profile and this browser.")}>
      <div className="grid gap-3 sm:grid-cols-3 max-w-2xl">
        {[['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'System', Monitor]].map(([v, l, I]) => (
          <button key={v} onClick={() => setTheme(v)} className={clsx('rounded-2xl border-2 p-4 text-start transition', theme === v ? 'border-brand bg-brand-soft' : 'border-line hover:border-line-strong')}>
            <div className={clsx('h-16 rounded-xl mb-3 border border-line', v === 'dark' ? 'bg-[#0a0d1a]' : v === 'light' ? 'bg-[#f6f7fb]' : 'bg-gradient-to-r from-[#f6f7fb] to-[#0a0d1a]')} />
            <span className="flex items-center gap-2 font-semibold"><I className="size-4" />{$t(l)}</span>
          </button>
        ))}
      </div>
    </Section>
    </div>
  );
}

const NOTIFS = [['assignment', 'Campaign assignments', 'When you are added to a campaign'], ['task', 'Tasks', 'New tasks, reassignments and completions'], ['budget', 'Budget alerts', 'Campaigns nearing or exceeding budget (managers)'], ['content', 'Content', 'Content assigned to you'], ['weekly_summary', 'Weekly summary', 'Every Sunday: the week in numbers, what needs attention and AI recommendations, by email and here (managers)']];
/** Managers can get this week's summary by email right away instead of waiting for Sunday. */
function WeeklySummaryNow() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await api.post('/weekly-summary/send-me'); toast.success($t('Summary sent'), $t('Check your email inbox.')); }
    catch (e) { toast.error($t('Could not send the summary'), errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Section title={$t('Weekly summary')} icon={Mail} subtitle={$t('Sent automatically every Sunday morning to administrators and managers. You can also get this week’s summary now.')}>
      <Button variant="secondary" icon={Mail} loading={busy} onClick={send}>{$t('Email me this week’s summary')}</Button>
    </Section>
  );
}

function NotificationsTab() {
  const { user, refresh, isManager } = useAuth();
  const toast = useToast();
  const [prefs, setPrefs] = useState(() => Object.fromEntries(NOTIFS.map(([k]) => [k, user.notificationPrefs?.[k] !== false])));
  const save = async () => { try { await api.patch('/auth/profile', { notificationPrefs: prefs }); refresh(); toast.success($t("Notification preferences saved")); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } };
  const shown = NOTIFS.filter(([k]) => k !== 'weekly_summary' || isManager);
  return (
    <div className="space-y-4">
    <Section title={$t("In-app notifications")} icon={Bell} subtitle={$t("Choose which events appear in your notification bell.")}>
      <div className="space-y-4 max-w-xl">{shown.map(([k, l, d]) => <Toggle key={k} checked={prefs[k]} onChange={(v) => setPrefs({ ...prefs, [k]: v })} label={$t(l)} description={$t(d)} />)}</div>
      <Button className="mt-5" onClick={save}>{$t("Save preferences")}</Button>
    </Section>
    {isManager && <WeeklySummaryNow />}
    </div>
  );
}

function CompanyTab() {
  const { refresh, can } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/settings/company');
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF({ companyName: data.companyName, email: data.email ?? '', phone: data.phone ?? '', website: data.website ?? '', address: data.address ?? '', currency: data.currency, timezone: data.timezone, budgetWarningThreshold: data.budgetWarningThreshold, allowSignup: data.allowSignup }); }, [data]);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading || !f) return <Spinner />;
  const editable = can('manage_settings');
  const save = async () => { try { await api.patch('/settings/company', f); await refresh(); toast.success($t("Company settings saved")); reload(); } catch (e) { toast.error($t("Could not save"), errorMessage(e)); } };
  const logo = async (file) => { const fd = new FormData(); fd.append('logo', file); try { await api.post('/settings/company/logo', fd); await refresh(); reload(); toast.success($t("Logo updated"), $t("It appears in the sidebar and PDF reports.")); } catch (e) { toast.error($t("Upload failed"), errorMessage(e)); } };
  const input = (k, props = {}) => <Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} readOnly={!editable} {...props} />;
  return (
    <Section title={$t("Company profile")} icon={Building2} subtitle={editable ? $t("Used across the app and on exported reports.") : $t("Only administrators can change company settings.")}>
      <div className="flex items-center gap-4 mb-6">
        <div className="size-16 rounded-2xl border border-line bg-surface-2 grid place-items-center overflow-hidden">{data.logoPath ? <img src={`/api/settings/logo?v=${data.updatedAt}`} alt="Company logo" className="size-full object-contain" /> : <Building2 className="size-6 text-ink-3" />}</div>
        {editable && <div className="flex gap-2"><label className="cursor-pointer inline-flex items-center gap-2 h-8 px-3 rounded-lg border border-line text-[13px] font-semibold hover:bg-surface-2"><Upload className="size-4" />{$t("Upload logo")}<input type="file" accept=".png,.jpg,.jpeg" className="hidden" onChange={(e) => e.target.files[0] && logo(e.target.files[0])} /></label>{data.logoPath && <Button size="sm" variant="ghost" icon={Trash2} onClick={async () => { await api.delete('/settings/company/logo'); refresh(); reload(); }}>{$t("Remove")}</Button>}</div>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 max-w-3xl">
        <Field label={$t("Company name")}>{input('companyName')}</Field>
        <Field label={$t("Contact email")}>{input('email', { type: 'email' })}</Field>
        <Field label={$t("Phone")}>{input('phone')}</Field>
        <Field label={$t("Website")}>{input('website')}</Field>
        <Field label={$t("Address")} className="sm:col-span-2">{input('address')}</Field>
        <Field label={$t("Currency (ISO code)")} hint={$t("e.g. USD, EUR, GBP, AED")}>{input('currency', { maxLength: 3 })}</Field>
        <Field label={$t("Timezone")}>{input('timezone')}</Field>
        <Field label={$t("Budget warning threshold (%)")} hint={$t("Campaigns at or above this share of budget are flagged.")}>{input('budgetWarningThreshold', { type: 'number', min: 50, max: 100 })}</Field>
        <div className="sm:col-span-2 pt-2"><Toggle checked={f.allowSignup} disabled={!editable} onChange={(v) => setF({ ...f, allowSignup: v })} label={$t("Accept join requests")} description={$t("People who have your company code can ask to join. You approve each request in Employees.")} /></div>
      </div>
      {editable && <Button className="mt-5" onClick={save}>{$t("Save company settings")}</Button>}
    </Section>
  );
}

/** Admins in demo mode: put the demo workspace back the way it was, e.g. right before a presentation. */
function DemoResetSection() {
  const toast = useToast();
  const status = useApi('/demo/status');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  if (!status.data?.available) return null;
  const run = async () => {
    setBusy(true); setErrs({});
    try {
      const { data } = await api.post('/demo/reset', { password, confirm });
      toast.success($t('Demo data restored'), $t('{c} campaigns and {k} clients are back.', { c: data.campaigns, k: data.clients }));
      setTimeout(() => window.location.reload(), 900);
    } catch (e) { setErrs(fieldErrors(e)); toast.error($t('Could not restore the demo data'), errorMessage(e)); setBusy(false); }
  };
  return (
    <Section title={$t('Restore demo data')} icon={RotateCcw} subtitle={$t('Deletes all campaigns, clients, audiences, tasks, content and non-admin accounts, then recreates the original demo workspace. Admin accounts, company settings and integrations are kept. Use it before a presentation.')}>
      <div className="grid gap-3 sm:grid-cols-2 max-w-xl">
        <Field label={$t('Current password')} error={errs.password}><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label={$t('Type RESET to confirm')} error={errs.confirm}><Input dir="ltr" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="RESET" /></Field>
      </div>
      <Button className="mt-4" variant="danger" icon={RotateCcw} loading={busy} disabled={!password || confirm !== 'RESET'} onClick={run}>{busy ? $t('Restoring… this takes a few seconds') : $t('Restore demo data')}</Button>
    </Section>
  );
}

function SystemTab() {
  const { isManager } = useAuth();
  const { data, loading } = useApi('/settings/system-status');
  const jobs = useApi('/io/jobs');
  if (loading || !data) return <Spinner />;
  const Row = ({ ok, label, detail }) => <div className="flex items-center gap-3 py-2.5 border-b border-line last:border-0">{ok ? <CheckCircle2 className="size-5 text-emerald-500" /> : <XCircle className="size-5 text-amber-500" />}<div className="flex-1"><div className="font-semibold text-[13.5px]">{label}</div><div className="text-[12.5px] text-ink-3">{detail}</div></div></div>;
  return (
    <div className="space-y-4">
      {/* The server's own setup: the API only sends it to the platform admin. */}
      {data.database && <Section title={$t("Configuration status")} icon={Server} subtitle={$t("Secrets are never displayed — only whether they are set on the server.")}>
        <Row ok={data.database.connected} label={$t("Database")} detail={`${data.database.provider} · ${data.database.connected ? 'connected' : 'unreachable'}`} />
        <Row ok={data.ai.configured} label={$t("AI assistant")} detail={data.ai.configured ? `${data.ai.providerLabel} · ${data.ai.model}` : `${data.ai.reason} Set AI_PROVIDER, AI_API_KEY, AI_MODEL.`} />
        {data.integrations.map((i) => <Row key={i.key} ok={i.configured} label={i.name} detail={i.configured ? $t("Credentials present — connect from Integrations") : `Missing: ${i.missing.join(', ')}`} />)}
      </Section>}
      {isManager && data.data && (
        <Section title={$t("Data management")} icon={Database} subtitle={$t("Export full datasets for backup or analysis.")}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">{Object.entries(data.data).map(([k, v]) => <div key={k} className="rounded-xl bg-surface-2 border border-line p-3"><div className="text-[12px] text-ink-3">{k === 'activityLogs' ? $t('Activity entries') : humanize(k)}</div><div className="text-lg font-extrabold">{v}</div></div>)}</div>
          <div className="flex flex-wrap gap-2">{['campaigns', 'clients', 'audiences', 'employees', 'tasks', 'budgets', 'expenses'].map((e) => <ExportMenu key={e} url={`/io/export/${e}`} label={humanize(e)} size="sm" />)}</div>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div><div className="eyebrow mb-2">{$t("Recent imports")}</div>{!jobs.data?.imports.length ? <p className="text-[12.5px] text-ink-3">{$t("None yet.")}</p> : <ul className="text-[12.5px] divide-y divide-line">{jobs.data.imports.slice(0, 8).map((j) => <li key={j.id} className="py-2 flex items-center gap-2"><Badge tone={j.status === 'completed' ? 'emerald' : j.status === 'partial' ? 'amber' : 'rose'}>{j.status}</Badge><span className="flex-1 truncate">{humanize(j.entity)} · {j.fileName}</span><span className="text-ink-3">{j.successRows}/{j.totalRows} · {ago(j.createdAt)}</span></li>)}</ul>}</div>
            <div><div className="eyebrow mb-2">{$t("Recent exports")}</div>{!jobs.data?.exports.length ? <p className="text-[12.5px] text-ink-3">{$t("None yet.")}</p> : <ul className="text-[12.5px] divide-y divide-line">{jobs.data.exports.slice(0, 8).map((j) => <li key={j.id} className="py-2 flex items-center gap-2"><Badge tone="slate" dot={false}>{j.format}</Badge><span className="flex-1 truncate">{j.entity}</span><span className="text-ink-3">{j.rowCount}{' '}{$t("rows ·")}{' '}{j.createdBy?.fullName} · {ago(j.createdAt)}</span></li>)}</ul>}</div>
          </div>
        </Section>
      )}
      <DemoResetSection />
    </div>
  );
}

export default function Settings({ portal }) {
  const { isClient, isManager, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tabs = [
    ['profile', 'Profile', User, ProfileTab], ['security', 'Security', ShieldCheck, SecurityTab], ['appearance', 'Appearance', Palette, AppearanceTab],
    ...(isClient || portal ? [] : [['notifications', 'Notifications', Bell, NotificationsTab], ['company', 'Company', Building2, CompanyTab], ...(isManager ? [['system', user?.isPlatformAdmin ? 'System & data' : 'Your data', Database, SystemTab]] : [])]),
  ];
  const tab = params.get('tab') ?? 'profile';
  const Active = (tabs.find((t) => t[0] === tab) ?? tabs[0])[3];
  return (
    <div className="animate-fade">
      <PageHeader title={$t("Settings")} subtitle={$t("Your profile, security and preferences — plus company configuration for administrators.")} />
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="card p-2 h-fit flex lg:flex-col overflow-x-auto" aria-label={$t("Settings sections")}>
          {tabs.map(([v, l, I]) => (
            <button key={v} onClick={() => setParams({ tab: v })} className={clsx('flex items-center gap-2.5 px-3 h-9 rounded-lg text-[13.5px] font-medium whitespace-nowrap', tab === v ? 'bg-brand-soft text-brand-ink font-semibold' : 'text-ink-2 hover:bg-surface-3')}><I className="size-4" />{$t(l)}</button>
          ))}
        </nav>
        <div key={tab} className="animate-fade min-w-0"><Active /></div>
      </div>
    </div>
  );
}
