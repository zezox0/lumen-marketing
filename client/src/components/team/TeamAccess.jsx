import { useState } from 'react';
import { Copy, Check, Mail, Link2, KeyRound, Send, X, Clock3, UserPlus, Share2 } from 'lucide-react';
import clsx from 'clsx';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { ago } from '../../lib/format';
import { Button, Badge, Field, Input, Select, Modal, IconButton } from '../ui';
import { t as $t } from '../../i18n';

/** Copies text and flips the icon to a check for a moment. */
function useCopy() {
  const [copied, setCopied] = useState(null);
  const copy = async (text, key = text) => {
    try { await navigator.clipboard.writeText(text); } catch { /* clipboard blocked: the text is still visible */ }
    setCopied(key);
    setTimeout(() => setCopied((k) => (k === key ? null : k)), 1600);
  };
  return [copied, copy];
}

const ROLE_OPTIONS = (isAdmin) => [
  { value: 'EMPLOYEE', label: $t('Employee') },
  { value: 'MANAGER', label: $t('Manager') },
  ...(isAdmin ? [{ value: 'ADMIN', label: $t('Administrator') }] : []),
];

/** "Invite by email": sends the email when possible and always shows the link to share directly. */
export function InviteModal({ open, onClose, onInvited }) {
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ email: '', role: 'EMPLOYEE' });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, copy] = useCopy();
  const close = () => { setResult(null); setForm({ email: '', role: 'EMPLOYEE' }); setErrs({}); onClose(); };
  const send = async () => {
    setBusy(true); setErrs({});
    try {
      const { data } = await api.post('/invitations', form);
      setResult(data);
      onInvited?.();
    } catch (e) { setErrs(fieldErrors(e)); toast.error($t('Could not send the invitation'), errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={close} icon={UserPlus} title={$t('Invite to your company')} subtitle={$t('They choose their own password and join right away, no approval needed.')}
      footer={result ? <Button onClick={close}>{$t('Done')}</Button> : <><Button variant="secondary" onClick={close}>{$t('Cancel')}</Button><Button icon={Send} loading={busy} disabled={!form.email} onClick={send}>{$t('Send invitation')}</Button></>}>
      {!result ? (
        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <Field label={$t('Email')} error={errs.email} required><Input type="email" dir="ltr" autoFocus value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && form.email && send()} placeholder="name@company.com" /></Field>
          <Field label={$t('Role')}><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} options={ROLE_OPTIONS(user.role === 'ADMIN')} /></Field>
        </div>
      ) : (
        <div className="space-y-4 animate-pop">
          <div className={clsx('flex items-start gap-3 rounded-xl px-4 py-3 text-[13px]', result.emailed ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200')}>
            {result.emailed ? <Mail className="size-4 mt-0.5 shrink-0" /> : <Share2 className="size-4 mt-0.5 shrink-0" />}
            <span>{result.emailed ? $t('Invitation emailed to {email}. You can also share the link below.', { email: result.email }) : $t('The email could not be sent to {email}. Copy the link and send it yourself (WhatsApp, chat…).', { email: result.email })}</span>
          </div>
          <Field label={$t('Invitation link')} hint={$t('Works once, for 7 days.')}>
            <div className="flex gap-2">
              <Input readOnly dir="ltr" value={result.link} className="font-mono text-[12px]" onFocus={(e) => e.target.select()} />
              <Button variant="secondary" icon={copied === 'link' ? Check : Copy} onClick={() => copy(result.link, 'link')}>{copied === 'link' ? $t('Copied') : $t('Copy')}</Button>
            </div>
          </Field>
        </div>
      )}
    </Modal>
  );
}

/** Join code + share link + pending invitations, shown at the top of Employees. */
export function TeamAccessPanel({ refreshKey, onChanged }) {
  const { can } = useAuth();
  const toast = useToast();
  const code = useApi('/settings/join-code', { k: refreshKey });
  const invites = useApi('/invitations', { k: refreshKey });
  const [copied, copy] = useCopy();
  if (!code.data) return null;
  const link = `${window.location.origin}/register?code=${code.data.joinCode}`;
  const regenerate = async () => {
    try { await api.post('/settings/join-code/regenerate'); code.reload(); toast.success($t('New company code created'), $t('The old code no longer works.')); } catch (e) { toast.error($t('Failed'), errorMessage(e)); }
  };
  const toggleOpen = async () => {
    try { await api.patch('/settings/join-code', { allowSignup: !code.data.allowSignup }); code.reload(); } catch (e) { toast.error($t('Failed'), errorMessage(e)); }
  };
  const revoke = async (id) => { try { await api.delete(`/invitations/${id}`); invites.reload(); onChanged?.(); } catch (e) { toast.error($t('Failed'), errorMessage(e)); } };
  const pending = invites.data?.items ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr] mb-4">
      <div className="card p-5 relative overflow-hidden">
        <div className="absolute -top-16 -end-16 size-48 rounded-full bg-brand/10 blur-2xl pointer-events-none" />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <div className="eyebrow flex items-center gap-1.5"><KeyRound className="size-3.5" />{$t('Company code')}</div>
            <p className="text-[12.5px] text-ink-3 mt-1 max-w-sm">{$t('Employees type this code when they sign up. You approve each request.')}</p>
          </div>
          <Badge tone={code.data.allowSignup ? 'emerald' : 'slate'}>{$t(code.data.allowSignup ? 'Accepting requests' : 'Closed')}</Badge>
        </div>
        <div className="relative mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => copy(code.data.joinCode, 'code')} title={$t('Copy')} dir="ltr"
            className="group font-mono text-[26px] sm:text-[30px] font-extrabold tracking-[0.18em] text-ink rounded-xl bg-surface-2 border border-line px-4 py-2 hover:border-brand/50 transition-colors flex items-center gap-3">
            {code.data.joinCode}
            {copied === 'code' ? <Check className="size-5 text-emerald-500" /> : <Copy className="size-5 text-ink-3 group-hover:text-brand" />}
          </button>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="soft" icon={copied === 'link' ? Check : Link2} onClick={() => copy(link, 'link')}>{copied === 'link' ? $t('Copied') : $t('Copy sign-up link')}</Button>
            {can('manage_settings') && <Button size="sm" variant="ghost" onClick={toggleOpen}>{$t(code.data.allowSignup ? 'Stop accepting requests' : 'Accept requests')}</Button>}
            {can('manage_settings') && <Button size="sm" variant="ghost" onClick={regenerate}>{$t('New code')}</Button>}
          </div>
        </div>
      </div>
      <div className="card p-5">
        <div className="eyebrow flex items-center gap-1.5"><Clock3 className="size-3.5" />{$t('Pending invitations')}{pending.length ? <span className="ms-1 text-brand">{pending.length}</span> : null}</div>
        {!pending.length ? <p className="mt-3 text-[13px] text-ink-3">{$t('No pending invitations. Use “Invite” to add someone by email.')}</p> : (
          <ul className="mt-2 divide-y divide-line">
            {pending.slice(0, 5).map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-2.5">
                <span className="grid place-items-center size-8 rounded-lg bg-surface-2 text-ink-3 shrink-0"><Mail className="size-4" /></span>
                <div className="flex-1 min-w-0"><div className="text-[13px] font-semibold truncate" dir="ltr">{i.email}</div><div className="text-[11.5px] text-ink-3">{$t(i.roleKey === 'MANAGER' ? 'Manager' : i.roleKey === 'ADMIN' ? 'Administrator' : 'Employee')} · {$t('expires')} {ago(i.expiresAt)}</div></div>
                <IconButton size="sm" icon={X} label={$t('Cancel invitation')} onClick={() => revoke(i.id)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
