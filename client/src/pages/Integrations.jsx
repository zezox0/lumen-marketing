import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plug, RefreshCw, Unplug, Settings2, ExternalLink, CheckCircle2, AlertTriangle, CircleDashed, Clock, Send, KeyRound, MessageCircle, Sparkles, Hourglass, HelpCircle, Megaphone, Inbox, Copy, Check, ChevronDown, PencilLine, Lock } from 'lucide-react';
import clsx from 'clsx';
import { useApi } from '../hooks/useApi';
import { useOptions } from '../hooks/useOptions';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { api, errorMessage, fieldErrors } from '../lib/api';
import { ago, dateTime, humanize, number } from '../lib/format';
import { PageHeader, Button, Card, Badge, Modal, Checkbox, ErrorState, SkeletonCards, useConfirm, Field, Input, Select, Spinner } from '../components/ui';
import { t as $t } from '../i18n';


const LOGO = {
  GOOGLE_ADS: <svg viewBox="0 0 48 48" className="size-7"><path fill="#FBBC04" d="M6.6 34.5 18.8 13.4l7.8 4.5-12.2 21.1z" /><path fill="#4285F4" d="M41.4 34.5 29.2 13.4a4.5 4.5 0 0 0-7.8 4.5l12.2 21.1a4.5 4.5 0 0 0 7.8-4.5z" /><circle cx="10.5" cy="36.8" r="4.5" fill="#34A853" /></svg>,
  FACEBOOK: <svg viewBox="0 0 48 48" className="size-7"><circle cx="24" cy="24" r="20" fill="#1877F2" /><path fill="#fff" d="M26.5 38V26.6h3.8l.6-4.4h-4.4v-2.8c0-1.3.4-2.1 2.2-2.1h2.3v-4a31 31 0 0 0-3.4-.2c-3.4 0-5.6 2-5.6 5.8v3.3h-3.8v4.4H22V38z" /></svg>,
  INSTAGRAM: <svg viewBox="0 0 48 48" className="size-7"><defs><radialGradient id="ig" cx="30%" cy="107%" r="150%"><stop offset="0" stopColor="#fdf497" /><stop offset=".05" stopColor="#fdf497" /><stop offset=".45" stopColor="#fd5949" /><stop offset=".6" stopColor="#d6249f" /><stop offset=".9" stopColor="#285AEB" /></radialGradient></defs><rect x="4" y="4" width="40" height="40" rx="11" fill="url(#ig)" /><rect x="13" y="13" width="22" height="22" rx="7" fill="none" stroke="#fff" strokeWidth="3" /><circle cx="24" cy="24" r="5.5" fill="none" stroke="#fff" strokeWidth="3" /><circle cx="31.5" cy="16.5" r="1.8" fill="#fff" /></svg>,
  WHATSAPP: <svg viewBox="0 0 48 48" className="size-7"><circle cx="24" cy="24" r="20" fill="#25D366" /><path fill="#fff" d="M33.6 28.8c-.5-.3-3-1.5-3.4-1.6-.5-.2-.8-.3-1.1.2l-1.6 1.9c-.3.3-.6.4-1.1.1a13.7 13.7 0 0 1-6.8-5.9c-.5-.9.5-.8 1.5-2.7.2-.3.1-.6 0-.9l-1.5-3.6c-.4-1-.8-.8-1.1-.8h-1a1.8 1.8 0 0 0-1.3.6 5.5 5.5 0 0 0-1.7 4.1 9.6 9.6 0 0 0 2 5.1 21.9 21.9 0 0 0 8.4 7.4c3.1 1.3 4.3 1.4 5.9 1.2a5 5 0 0 0 3.3-2.3 4.1 4.1 0 0 0 .3-2.3c-.1-.2-.4-.3-.9-.5z" /></svg>,
};
const STATUS = {
  CONNECTED: { label: 'Connected · verified', icon: CheckCircle2, tone: 'emerald' },
  DISCONNECTED: { label: 'Not connected', icon: CircleDashed, tone: 'slate' },
  NOT_CONFIGURED: { label: 'Setup required', icon: KeyRound, tone: 'amber' },
  ERROR: { label: 'Connection error', icon: AlertTriangle, tone: 'rose' },
};
/** Server-side setup steps: shown to the platform admin only. */
const SETUP = {
  GOOGLE_ADS: ['Create an OAuth client (Web) in Google Cloud Console and enable the Google Ads API.', 'Apply for a Google Ads developer token (Standard/Basic access for production accounts).', 'Add the redirect URI shown below to the OAuth client.', 'Set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_ADS_DEVELOPER_TOKEN (and GOOGLE_ADS_LOGIN_CUSTOMER_ID for MCC) in server/.env and restart.'],
  FACEBOOK: ['Create a Meta app (Business type) at developers.facebook.com and add Facebook Login + Marketing API.', 'Request ads_read, pages_read_engagement, read_insights, instagram_basic, instagram_manage_insights via App Review for production.', 'Add the redirect URI shown below as a valid OAuth redirect.', 'Set META_APP_ID and META_APP_SECRET in server/.env and restart.'],
  INSTAGRAM: ['Instagram Business/Creator accounts are reached through a linked Facebook Page.', 'Configure and connect “Facebook & Meta Ads” — linked Instagram accounts appear automatically.'],
};

/** What a company needs on its own side before connecting. No server settings here. */
const NEEDS = {
  GOOGLE_ADS: ['A Google account that can open your Google Ads account.', 'Press “Connect”, sign in to Google and approve access.', 'Choose which ad accounts to sync. Your campaigns and their results then appear here.'],
  FACEBOOK: ['A Facebook account that manages your Page and your ad account.', 'Press “Connect”, sign in to Facebook and choose your Pages and ad accounts.', 'Choose what to sync. Your campaigns and their results then appear here.'],
  INSTAGRAM: ['Your Instagram account must be a professional account (Business or Creator).', 'Link it to your Facebook Page from the Instagram settings.', 'Connect “Facebook & Meta Ads” and your Instagram account appears here automatically.'],
  WHATSAPP: ['In your app on Meta for Developers, add WhatsApp. Meta gives you a free test number to start with.', 'Open WhatsApp → API Setup and copy the two IDs: the phone number ID and the WhatsApp Business Account ID.', 'Create an access token. The one on that page lasts 24 hours; for a permanent one, create a system user in Meta Business settings with the two WhatsApp permissions.', 'Press “Connect” and paste them. We check them with Meta, then you can send templates that Meta approved.'],
};

/** An integration the platform has not switched on: say so plainly, with nothing to press. */
function UnavailableCard({ item }) {
  return (
    <div className="card p-5 flex items-start gap-4 bg-surface-2/40">
      <span className="grid place-items-center size-12 rounded-2xl bg-surface-2 border border-line shrink-0 grayscale opacity-60">{LOGO[item.key]}</span>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-[16px] text-ink-2">{$t(item.name)}</h3><Badge tone="slate" dot={false}><Hourglass className="size-3" />{$t('Not available yet')}</Badge></div>
        <p className="text-[13px] text-ink-3 mt-1">{$t(item.description)}</p>
      </div>
    </div>
  );
}

/** Each company connects its own WhatsApp number. Secrets are sent once, stored encrypted and never shown again. */
function WhatsAppConnectModal({ open, onClose, onConnected, onHelp }) {
  const toast = useToast();
  const { data: saved } = useApi(open ? '/integrations/whatsapp/settings' : null);
  const empty = { phoneNumberId: '', wabaId: '', accessToken: '', appSecret: '' };
  const [form, setForm] = useState(empty);
  const [errs, setErrs] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [replies, setReplies] = useState(false);
  useEffect(() => { if (open) { setForm(empty); setErrs({}); setError(null); setReplies(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && saved?.phoneNumberId) setForm((v) => ({ ...v, phoneNumberId: v.phoneNumberId || saved.phoneNumberId, wabaId: v.wabaId || saved.wabaId })); }, [open, saved]);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErrs({ ...errs, [k]: undefined }); };
  const updating = !!saved?.phoneNumberId;
  const submit = async () => {
    setBusy(true); setErrs({}); setError(null);
    try {
      await api.post('/integrations/whatsapp/connect', form);
      toast.success($t('WhatsApp connected'), $t('Meta accepted your number. You can send approved templates now.'));
      onConnected(); onClose();
    } catch (e) {
      const fields = fieldErrors(e);
      setErrs(fields);
      if (fields.appSecret) setReplies(true);
      if (!Object.keys(fields).length) setError(errorMessage(e));
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} icon={MessageCircle} title={updating ? $t('Update WhatsApp details') : $t('Connect your WhatsApp number')} subtitle={$t('Messages are sent from your company’s own number.')}
      footer={<><Button variant="ghost" icon={HelpCircle} onClick={onHelp}>{$t('Where do I find these?')}</Button><Button icon={Plug} loading={busy} disabled={!form.phoneNumberId || !form.wabaId || !form.accessToken} onClick={submit}>{busy ? $t('Checking with Meta…') : updating ? $t('Check and save') : $t('Connect')}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }} autoComplete="off">
        {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 text-[13px]" role="alert">{error}</div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={$t('Phone number ID')} required error={errs.phoneNumberId} htmlFor="waPhone"><Input id="waPhone" dir="ltr" inputMode="numeric" autoComplete="off" className="font-mono" value={form.phoneNumberId} onChange={set('phoneNumberId')} /></Field>
          <Field label={$t('WhatsApp Business Account ID')} required error={errs.wabaId} htmlFor="waAccount"><Input id="waAccount" dir="ltr" inputMode="numeric" autoComplete="off" className="font-mono" value={form.wabaId} onChange={set('wabaId')} /></Field>
        </div>
        <Field label={$t('Access token')} required error={errs.accessToken} htmlFor="waToken" hint={updating ? $t('For your security the saved token is never shown. Paste a token to save changes.') : undefined}><Input id="waToken" type="password" dir="ltr" autoComplete="new-password" value={form.accessToken} onChange={set('accessToken')} /></Field>
        <div className="rounded-xl border border-line">
          <button type="button" aria-expanded={replies} onClick={() => setReplies(!replies)} className="w-full flex items-center gap-2 px-3.5 py-3 text-[13px] font-semibold text-ink-2 hover:text-ink"><Inbox className="size-4 text-ink-3" />{$t('Receive customer replies (optional)')}<ChevronDown className={clsx('size-4 ms-auto transition-transform', replies && 'rotate-180')} /></button>
          {replies && <div className="px-3.5 pb-3.5"><Field label={$t('App secret')} error={errs.appSecret} htmlFor="waSecret" hint={saved?.hasAppSecret ? $t('Already saved. Leave it empty to keep it.') : $t('In your Meta app: App settings → Basic. It proves that incoming replies really come from Meta.')}><Input id="waSecret" type="password" dir="ltr" autoComplete="new-password" value={form.appSecret} onChange={set('appSecret')} /></Field></div>}
        </div>
        <p className="flex items-start gap-2 text-[12px] text-ink-3"><Lock className="size-3.5 mt-0.5 shrink-0" />{$t('Your token is stored encrypted. Nobody can see it, not even your employees.')}</p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** The address and code a company registers in its own Meta app so customers' replies arrive here. */
function WhatsAppReplies({ onEdit }) {
  const { data } = useApi('/integrations/whatsapp/settings');
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(null);
  if (!data?.connected) return null;
  const copy = async (k, v) => { try { await navigator.clipboard.writeText(v); setCopied(k); setTimeout(() => setCopied(null), 1600); } catch { /* clipboard blocked: the text is selectable */ } };
  const row = (k, label, v) => <Field label={label}><div className="flex gap-2"><Input readOnly dir="ltr" className="font-mono text-[12px]" value={v} onFocus={(e) => e.target.select()} /><Button variant="secondary" icon={copied === k ? Check : Copy} onClick={() => copy(k, v)}>{copied === k ? $t('Copied') : $t('Copy')}</Button></div></Field>;
  return (
    <div className="rounded-xl border border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 px-3.5 py-3 text-[13px] font-semibold"><Inbox className="size-4 text-ink-3" />{$t('Receive customer replies')}<ChevronDown className={clsx('size-4 ms-auto transition-transform', open && 'rotate-180')} /></button>
      {open && (
        <div className="px-3.5 pb-4 space-y-3">
          {!data.hasAppSecret ? <div className="flex flex-wrap items-center gap-3 text-[13px] text-ink-2"><span className="flex-1 min-w-[220px]">{$t('Add your app secret first, so we can tell that replies really come from Meta.')}</span><Button size="sm" variant="soft" onClick={onEdit}>{$t('Add app secret')}</Button></div> : (
            <>
              <p className="text-[13px] text-ink-2">{$t('In your Meta app open WhatsApp → Configuration → Webhook, paste these two, then subscribe to “messages”.')}</p>
              {row('url', $t('Callback URL'), data.webhookUrl)}
              {row('token', $t('Verify token'), data.verifyToken)}
              {!data.publicUrl && <p className="text-[12.5px] text-amber-700 dark:text-amber-300">{$t('Replies start arriving once the site is online at a public address. Sending works now.')}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function WhatsAppPanel({ onEdit }) {
  const toast = useToast();
  const o = useOptions(['campaigns']);
  const tpl = useApi('/integrations/whatsapp/templates');
  const msgs = useApi('/integrations/whatsapp/messages');
  const [form, setForm] = useState({ to: '', template: '', language: 'en_US', params: '', campaignId: '' });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const approved = (tpl.data?.items ?? []).filter((t) => t.status === 'APPROVED');
  const sel = approved.find((t) => t.name === form.template);
  const send = async () => {
    setBusy(true);
    try {
      await api.post('/integrations/whatsapp/send', { to: form.to, template: form.template, language: sel?.language ?? form.language, params: form.params ? form.params.split('|').map((s) => s.trim()) : [], campaignId: form.campaignId ? Number(form.campaignId) : undefined, confirm: true });
      toast.success($t("Message sent"), `Template “${form.template}” sent.`);
      setConfirmOpen(false); msgs.reload();
    } catch (e) { toast.error($t("Send failed"), errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={$t("Recipient phone")} hint={$t("International format, e.g. +14155550123. Recipient must have opted in.")}><Input value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} placeholder="+1…" /></Field>
        <Field label={$t("Approved template")}>{tpl.loading ? <Spinner /> : tpl.error ? <p className="text-[12.5px] text-rose-500">{tpl.error}</p> : <Select value={form.template} onChange={(e) => setForm({ ...form, template: e.target.value })} options={approved.map((t) => ({ value: t.name, label: `${t.name} (${t.language})` }))} placeholder={$t("Choose a template")} />}</Field>
        <Field label={$t("Body parameters")} hint={$t("Separate values with |")} className="md:col-span-2"><Input value={form.params} onChange={(e) => setForm({ ...form, params: e.target.value })} placeholder={$t("Jordan | 20% off")} /></Field>
        <Field label={$t("Related campaign (optional)")}><Select value={form.campaignId} onChange={(e) => setForm({ ...form, campaignId: e.target.value })} options={o.campaigns ?? []} placeholder={$t("None")} /></Field>
      </div>
      {sel?.body && <div className="rounded-xl bg-[#e7ffdb] dark:bg-emerald-900/30 text-[13px] p-3 whitespace-pre-wrap border border-emerald-200 dark:border-emerald-800">{sel.body}</div>}
      <Button icon={Send} disabled={!form.to || !form.template} onClick={() => setConfirmOpen(true)}>{$t("Review & send")}</Button>
      <div>
        <div className="eyebrow mb-2">{$t("Recent messages")}</div>
        {!msgs.data?.items.length ? <p className="text-[12.5px] text-ink-3">{$t("No messages yet.")}</p> : (
          <ul className="divide-y divide-line rounded-xl border border-line max-h-60 overflow-y-auto">{msgs.data.items.map((m) => (
            <li key={m.id} className="px-3 py-2 text-[12.5px] flex items-center gap-3"><Badge tone={m.direction === 'in' ? 'sky' : 'brand'} dot={false}>{m.direction === 'in' ? $t("In") : $t("Out")}</Badge><span className="font-mono">+{m.phone.slice(0, -4).replace(/\d/g, '•')}{m.phone.slice(-4)}</span><span className="flex-1 truncate text-ink-2">{m.template ?? m.body}</span><Badge tone={m.status === 'failed' ? 'rose' : m.status === 'read' || m.status === 'delivered' ? 'emerald' : 'slate'}>{m.status}</Badge><span className="text-ink-3">{ago(m.createdAt)}</span></li>
          ))}</ul>
        )}
      </div>
      <WhatsAppReplies onEdit={onEdit} />
      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} size="sm" title={$t("Send WhatsApp message?")} footer={<><Button variant="secondary" onClick={() => setConfirmOpen(false)}>{$t("Cancel")}</Button><Button icon={Send} loading={busy} onClick={send}>{$t("Send now")}</Button></>}>
        <p className="text-[13.5px] text-ink-2">{$t("Template")}{' '}<b>{form.template}</b>{' '}{$t("will be sent to")}{' '}<b>{form.to}</b>{' '}{$t("from your verified business number. This is delivered immediately and may incur WhatsApp conversation charges.")}</p>
      </Modal>
    </div>
  );
}

function ConfigureModal({ item, onClose, onChanged, onEditWhatsApp }) {
  const toast = useToast();
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (item) setSel(item.accounts.filter((a) => a.selected).map((a) => a.id)); }, [item]);
  if (!item) return null;
  const refresh = async () => { setBusy(true); try { await api.post(`/integrations/${item.slug}/accounts/refresh`); onChanged(); toast.success($t("Accounts refreshed")); } catch (e) { toast.error($t("Could not list accounts"), errorMessage(e)); } finally { setBusy(false); } };
  const save = async () => { try { await api.put(`/integrations/${item.slug}/accounts`, { ids: sel }); toast.success($t("Sync selection saved")); onChanged(); onClose(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } };
  const group = (type) => item.accounts.filter((a) => a.type === type);
  return (
    <Modal open onClose={onClose} title={$t('Configure {name}', { name: $t(item.name) })} subtitle={item.externalUser ? $t('Connected as {user}', { user: item.externalUser }) : undefined} size="lg" icon={Settings2}
      footer={item.key !== 'WHATSAPP' && <><Button variant="ghost" icon={RefreshCw} loading={busy} onClick={refresh}>{$t("Refresh accounts")}</Button><Button onClick={save}>{$t("Save selection")}</Button></>}>
      {item.key === 'WHATSAPP' ? <WhatsAppPanel onEdit={onEditWhatsApp} /> : !item.accounts.length ? <p className="text-[13px] text-ink-3">{$t("No accounts were returned by the API for this login. Make sure the user has access to an ad account or page, then refresh.")}</p> : (
        <div className="space-y-5">
          {[['ad_account', 'Ad accounts — campaign & daily metrics sync'], ['manager', 'Manager accounts'], ['page', 'Facebook Pages — organic follower snapshot'], ['instagram', 'Instagram Business accounts — followers & media count']].map(([type, label]) => group(type).length > 0 && (
            <div key={type}>
              <div className="eyebrow mb-2">{$t(label)}</div>
              <div className="space-y-1.5">{group(type).map((a) => (
                <label key={a.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 hover:bg-surface-2 cursor-pointer">
                  <Checkbox checked={sel.includes(a.id)} onChange={(v) => setSel(v ? [...sel, a.id] : sel.filter((x) => x !== a.id))} />
                  <span className="flex-1"><span className="block font-semibold text-[13.5px]">{a.name}</span><span className="text-[11.5px] text-ink-3 font-mono">{a.externalId}</span></span>
                  {a.meta?.followers != null && <span className="text-[12px] text-ink-2">{number(a.meta.followers)}{' '}{$t("followers")}</span>}
                  {a.meta?.currency && <Badge tone="slate" dot={false}>{a.meta.currency}</Badge>}
                </label>
              ))}</div>
            </div>
          ))}
          <p className="text-[12px] text-ink-3">{$t("Synced campaigns appear in Campaigns (marked “Synced from…”) and their metrics are stored as verified data, separate from manual entries.")}</p>
        </div>
      )}
    </Modal>
  );
}

export default function Integrations() {
  const toast = useToast();
  const { user, can } = useAuth();
  const operator = !!user?.isPlatformAdmin;
  const [params, setParams] = useSearchParams();
  const { data, loading, error, reload } = useApi('/integrations');
  const { data: sys } = useApi(operator ? '/settings/system-status' : null);
  const [busy, setBusy] = useState(null);
  const [configure, setConfigure] = useState(null);
  const [setup, setSetup] = useState(null);
  const [waForm, setWaForm] = useState(false);
  const [confirm, dialog] = useConfirm();
  useEffect(() => {
    if (params.get('connected')) toast.success($t("Integration connected"), $t("The connection was verified with the provider."));
    if (params.get('error')) toast.error($t("Connection failed"), params.get('error'));
    if (params.get('connected') || params.get('error')) setParams({}, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (item, kind) => {
    if (item.key === 'WHATSAPP' && kind === 'connect') { setWaForm(true); return; }
    setBusy(`${item.key}:${kind}`);
    try {
      if (kind === 'connect') {
        const { data: r } = await api.post(`/integrations/${item.slug}/connect`);
        if (r.authUrl) { window.location.href = r.authUrl; return; }
        toast.success($t("Connected"), `${item.name} verified.`);
      } else if (kind === 'sync') {
        const { data: r } = await api.post(`/integrations/${item.slug}/sync`);
        toast.success($t("Sync complete"), `${r.campaigns} campaigns · ${r.metrics} daily metric rows · ${r.accounts} accounts`);
      }
      reload();
    } catch (e) { toast.error(kind === 'sync' ? 'Sync failed' : 'Could not connect', errorMessage(e)); reload(); } finally { setBusy(null); }
  };
  const disconnect = (item) => confirm({ title: $t('Disconnect {name}?', { name: $t(item.name) }), description: $t("Stored tokens are deleted and revoked where the provider supports it. Previously synced metrics remain, labelled with their source."), confirmLabel: $t("Disconnect"), onConfirm: async () => { try { await api.post(`/integrations/${item.slug}/disconnect`); toast.success($t("Disconnected")); reload(); } catch (e) { toast.error($t("Failed"), errorMessage(e)); } } });
  const apiBase = `${window.location.origin}/api`;
  // Server setup steps exist only for the ad platforms, and only the platform admin sees them.
  const technical = operator && !!SETUP[setup?.key];
  const usable = (data?.items ?? []).filter((i) => i.status !== 'UNAVAILABLE');
  const unavailable = (data?.items ?? []).filter((i) => i.status === 'UNAVAILABLE');

  return (
    <div className="animate-fade space-y-5">
      <PageHeader title={$t("Integrations")} subtitle={operator ? $t("Connect ad platforms and messaging through their official APIs. Status is only “connected” after the provider verifies the credentials.") : $t('Connect your ad accounts and their results come in automatically.')} />
      {sys?.ai && (
        <Card className="flex items-center gap-4">
          <span className="grid place-items-center size-11 rounded-xl bg-gradient-to-br from-indigo-500 to-teal-500 text-white"><Sparkles className="size-5" /></span>
          <div className="flex-1"><div className="font-bold">{$t("AI provider")}</div><div className="text-[13px] text-ink-2">{sys.ai.configured ? `${sys.ai.providerLabel} · model ${sys.ai.model}` : sys.ai.reason}</div></div>
          <Badge tone={sys.ai.configured ? 'emerald' : 'amber'}>{sys.ai.configured ? $t("Configured") : $t("Not configured")}</Badge>
        </Card>
      )}
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards count={4} h="h-64" className="grid gap-4 md:grid-cols-2" /> : (
        <>
        {!!unavailable.length && !usable.some((i) => i.key !== 'WHATSAPP') && (
          <div className="card p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <span className="grid place-items-center size-14 rounded-2xl bg-brand-soft text-brand shrink-0"><Plug className="size-6" /></span>
            <div className="flex-1">
              <h2 className="font-extrabold text-[17px]">{$t('Connecting ad accounts is not available yet')}</h2>
              <p className="mt-1 text-[13.5px] text-ink-2 max-w-2xl leading-relaxed">{$t('You don’t need to do anything here. Everything else works normally: add your campaigns yourself or import them from an Excel file.')}</p>
            </div>
            {can('view_campaigns') && <Link to="/campaigns"><Button icon={Megaphone}>{$t('Go to campaigns')}</Button></Link>}
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {usable.map((i) => {
            const st = STATUS[i.status];
            const linked = !!i.linkedTo;
            return (
              <div key={i.key} className={clsx('card p-5 flex flex-col', i.status === 'CONNECTED' && 'ring-1 ring-emerald-500/30')}>
                <div className="flex items-start gap-4">
                  <span className="grid place-items-center size-12 rounded-2xl bg-surface-2 border border-line shrink-0">{LOGO[i.key]}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-[16px]">{$t(i.name)}</h3><Badge tone={st.tone}><st.icon className="size-3" />{$t(st.label)}</Badge></div>
                    <p className="text-[13px] text-ink-2 mt-1">{$t(i.description)}</p>
                  </div>
                </div>
                <div className={clsx('mt-4 grid gap-2 text-[12px]', i.key !== 'WHATSAPP' && 'grid-cols-2')}>
                  <div className="rounded-lg bg-surface-2 px-3 py-2"><div className="text-ink-3">{$t("Account")}</div><div className="font-semibold truncate">{i.externalUser ?? (linked && i.accounts.length ? `${i.accounts.length} linked` : '—')}</div></div>
                  {i.key !== 'WHATSAPP' && <div className="rounded-lg bg-surface-2 px-3 py-2"><div className="text-ink-3 flex items-center gap-1"><Clock className="size-3" />{$t("Last sync")}</div><div className="font-semibold">{i.lastSyncAt ? ago(i.lastSyncAt) : $t("Never")}{i.lastSyncStatus && <span className={clsx('ms-1 font-normal', i.lastSyncStatus === 'failed' ? 'text-rose-500' : 'text-ink-3')}>· {$t(i.lastSyncStatus)}</span>}</div>{i.status === 'CONNECTED' && <div className="mt-0.5 text-[11px] text-ink-3">{i.accounts.some((a) => a.selected) ? $t('Updates by itself every day') : $t('Choose accounts in “Configure” to start the daily sync')}</div>}</div>}
                </div>
                {i.lastError && <p className="mt-3 text-[12px] text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">{$t(i.lastError)}</p>}
                {i.status === 'NOT_CONFIGURED' && i.missingEnv && <p className="mt-3 text-[12px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 rounded-lg px-3 py-2">{$t("Missing on the server:")}{' '}<span className="font-mono">{i.missingEnv.join(', ')}</span></p>}
                <div className="mt-auto pt-4 flex flex-wrap gap-2">
                  {linked ? (
                    <span className="text-[12.5px] text-ink-3 py-2">{$t("Managed through the Facebook & Meta connection.")}</span>
                  ) : i.status === 'CONNECTED' ? (
                    <>
                      <Button size="sm" variant="secondary" icon={i.key === 'WHATSAPP' ? MessageCircle : Settings2} onClick={() => setConfigure(i)}>{i.key === 'WHATSAPP' ? $t("Messages") : $t("Configure")}</Button>
                      {i.key === 'WHATSAPP' && <Button size="sm" variant="ghost" icon={PencilLine} onClick={() => setWaForm(true)}>{$t('Update details')}</Button>}
                      {i.key !== 'WHATSAPP' && <Button size="sm" icon={RefreshCw} loading={busy === `${i.key}:sync`} disabled={!i.accounts.some((a) => a.selected)} onClick={() => act(i, 'sync')}>{$t("Sync now")}</Button>}
                      <Button size="sm" variant="danger-ghost" icon={Unplug} onClick={() => disconnect(i)}>{$t("Disconnect")}</Button>
                    </>
                  ) : (
                    <Button size="sm" icon={Plug} disabled={i.status === 'NOT_CONFIGURED'} loading={busy === `${i.key}:connect`} onClick={() => act(i, 'connect')}>{i.status === 'ERROR' ? $t("Reconnect") : $t("Connect")}</Button>
                  )}
                  <Button size="sm" variant="ghost" icon={operator && SETUP[i.key] ? KeyRound : HelpCircle} onClick={() => setSetup(i)}>{operator && SETUP[i.key] ? $t("Setup guide") : $t('How it works')}</Button>
                </div>
              </div>
            );
          })}
          {unavailable.map((i) => <UnavailableCard key={i.key} item={i} />)}
          {operator && <div className="card p-5 border-dashed flex flex-col items-center justify-center text-center text-ink-3 min-h-[200px]">
            <Plug className="size-6 mb-2" /><div className="font-semibold text-ink-2">{$t("More integrations")}</div><p className="text-[12.5px] mt-1 max-w-xs">{$t("TikTok Ads, LinkedIn Ads and GA4 can be added as providers in")}{' '}<span className="font-mono">{$t("server/src/integrations/providers")}</span>.</p>
          </div>}
        </div>
        </>
      )}
      <ConfigureModal item={configure} onClose={() => setConfigure(null)} onChanged={reload} onEditWhatsApp={() => { setConfigure(null); setWaForm(true); }} />
      <WhatsAppConnectModal open={waForm} onClose={() => setWaForm(false)} onConnected={reload} onHelp={() => setSetup(data.items.find((i) => i.key === 'WHATSAPP'))} />
      <Modal open={!!setup} onClose={() => setSetup(null)} title={technical ? $t('Set up {name}', { name: $t(setup?.name ?? '') }) : $t('Connecting {name}', { name: $t(setup?.name ?? '') })} icon={technical ? KeyRound : HelpCircle} size={technical ? 'lg' : 'md'}>
        {setup && !technical && <ol className="list-decimal ps-5 space-y-2.5 text-[13.5px] text-ink-2">{NEEDS[setup.key].map((s) => <li key={s}>{$t(s)}</li>)}</ol>}
        {setup && technical && (
          <div className="space-y-4 text-[13.5px]">
            <ol className="list-decimal ps-5 space-y-2 text-ink-2">{SETUP[setup.key].map((s) => <li key={s}>{$t(s)}</li>)}</ol>
            {setup.key === 'GOOGLE_ADS' && <Field label={$t("OAuth redirect URI")}><Input readOnly value={`${apiBase}/integrations/oauth/google/callback`} onFocus={(e) => e.target.select()} /></Field>}
            {setup.key === 'FACEBOOK' && <Field label={$t("OAuth redirect URI")}><Input readOnly value={`${apiBase}/integrations/oauth/meta/callback`} onFocus={(e) => e.target.select()} /></Field>}
            <p className="text-[12.5px] text-ink-3">{$t("The redirect URI uses the server's APP_URL setting; it must match exactly what you register with the provider. Tokens are stored encrypted (AES-256-GCM) and never sent to the browser.")}</p>
            <a href={setup.docs} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-brand font-semibold">{$t("Official documentation")}{' '}<ExternalLink className="size-3.5" /></a>
          </div>
        )}
      </Modal>
      {dialog}
    </div>
  );
}

export { dateTime, humanize };
