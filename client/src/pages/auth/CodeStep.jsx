import { useState } from 'react';
import { LogIn, MailOpen, RotateCw, ArrowLeft } from 'lucide-react';
import { Button, Field, Input } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { useCountdown, mmss } from './recovery';
import { t as $t } from '../../i18n';

/**
 * "Enter the 6-digit code we emailed you": used after the password (two-step sign-in) and
 * after a new company owner signs up. `onVerify(code)` does the check; `resendUrl` asks for a new code.
 */
export function CodeStep({ challenge, setChallenge, onVerify, resendUrl, onBack, submitLabel = 'Verify and sign in', intro = 'We sent a 6-digit sign-in code to' }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const resendLeft = useCountdown(challenge.resendAt);

  const verify = async (value = code) => {
    if (!/^\d{6}$/.test(value) || busy) return;
    setBusy(true); setError(null); setInfo(null);
    try {
      await onVerify(value);
    } catch (err) {
      setError(errorMessage(err, 'That code is incorrect or has expired.'));
      setCode('');
      setBusy(false);
    }
  };
  const resend = async () => {
    setError(null); setInfo(null);
    try {
      const { data } = await api.post(resendUrl, { challengeId: challenge.challengeId });
      setChallenge({ ...challenge, resendAt: Date.now() + data.resendAfter * 1000 });
      setInfo($t('A new code is on its way. Earlier codes no longer work.'));
    } catch (err) {
      setError(errorMessage(err, 'Could not send a new code. Please try again.'));
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="space-y-4 animate-step" noValidate>
      <div className="flex items-center gap-3 rounded-xl bg-surface-2 border border-line px-3.5 py-3">
        <span className="grid place-items-center size-9 rounded-lg bg-brand-soft text-brand shrink-0"><MailOpen className="size-[18px]" /></span>
        <div className="min-w-0 text-[13px]">
          <div className="text-ink-3">{$t(intro)}</div>
          <div className="font-semibold text-ink truncate" dir="ltr">{challenge.email}</div>
        </div>
      </div>
      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 text-[13px]" role="alert">{error}</div>}
      {info && <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 text-[13px]" role="status">{info}</div>}
      <Field label={$t('6-digit code')} htmlFor="code">
        <Input id="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} placeholder="••••••"
          className="text-center text-2xl font-bold tracking-[0.5em] h-14"
          value={code} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) verify(v); }} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length !== 6} icon={LogIn}>{$t(submitLabel)}</Button>
      <div className="flex items-center justify-between text-[13px]">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink"><ArrowLeft className="size-4" />{$t('Back')}</button>
        <button type="button" onClick={resend} disabled={resendLeft > 0} className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline disabled:text-ink-3 disabled:no-underline">
          <RotateCw className="size-3.5" />{resendLeft > 0 ? $t('Resend in {t}', { t: mmss(resendLeft) }) : $t('Resend code')}
        </button>
      </div>
    </form>
  );
}
