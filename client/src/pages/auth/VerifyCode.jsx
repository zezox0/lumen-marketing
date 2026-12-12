import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, MailOpen, RotateCw, ShieldCheck, Clock3 } from 'lucide-react';
import clsx from 'clsx';
import { AuthShell } from './AuthShell';
import { RecoverySteps, Notice, recovery, useCountdown, mmss } from './recovery';
import { Button } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { t as $t } from '../../i18n';

const LEN = 6;
const empty = () => Array(LEN).fill('');

/** Step 2 of 3: enter the 6-digit code from the email. */
export default function VerifyCode() {
  const nav = useNavigate();
  const [state, setState] = useState(recovery.get);
  const [digits, setDigits] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [shake, setShake] = useState(0);
  const [verified, setVerified] = useState(false);
  const refs = useRef([]);
  const resendLeft = useCountdown(state.resendAt);
  const expiresLeft = useCountdown(state.expiresAt);

  useEffect(() => { refs.current[0]?.focus(); }, []);

  if (!state.email) return <Navigate to="/forgot-password" replace />;

  const focus = (i) => refs.current[Math.max(0, Math.min(LEN - 1, i))]?.focus();
  const code = digits.join('');

  const verify = async (value = code) => {
    if (value.length !== LEN || busy) return;
    setBusy(true); setError(null); setInfo(null);
    try {
      const { data } = await api.post('/auth/verify-otp', { email: state.email, code: value });
      recovery.set({ resetToken: data.resetToken, resetExpiresAt: Date.now() + data.expiresIn * 1000, resendAt: null, expiresAt: null });
      setVerified(true);
      setTimeout(() => nav('/reset-password', { replace: true }), 650);
    } catch (err) {
      setError(errorMessage(err, 'That code is incorrect or has expired.'));
      setShake((n) => n + 1);
      setDigits(empty());
      setTimeout(() => focus(0), 0);
      setBusy(false);
    }
  };

  /** Writes digits starting at box `from`, e.g. when pasting or using SMS/email autofill. */
  const fill = (from, raw) => {
    const incoming = raw.replace(/\D/g, '').slice(0, LEN - from).split('');
    if (!incoming.length) return;
    const next = [...digits];
    incoming.forEach((d, k) => { next[from + k] = d; });
    setDigits(next);
    setError(null);
    const joined = next.join('');
    if (joined.length === LEN && !next.includes('')) { focus(LEN - 1); verify(joined); } else focus(from + incoming.length);
  };

  const onChange = (i, e) => {
    const v = e.target.value;
    if (!v) { const next = [...digits]; next[i] = ''; setDigits(next); return; }
    // Full code (autofill / paste into one box) → spread it from the first box.
    if (v.replace(/\D/g, '').length >= LEN) return fill(0, v.replace(/\D/g, '').slice(-LEN));
    // Typing into a box that already had a digit: keep only the new one.
    fill(i, v.length === 2 && digits[i] ? v.replace(digits[i], '') || v.slice(-1) : v);
  };

  const onKeyDown = (i, e) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      e.preventDefault();
      const next = [...digits]; next[i - 1] = ''; setDigits(next); focus(i - 1);
    } else if (e.key === 'ArrowLeft') { e.preventDefault(); focus(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); focus(i + 1); }
    else if (e.key === 'Enter') { e.preventDefault(); verify(); }
  };

  const onPaste = (i, e) => {
    e.preventDefault();
    fill(code.length === LEN ? 0 : i, e.clipboardData.getData('text'));
  };

  const resend = async () => {
    if (resendLeft > 0 || resending) return;
    setResending(true); setError(null); setInfo(null);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: state.email });
      const now = Date.now();
      setState(recovery.set({ resendAt: now + data.resendAfter * 1000, expiresAt: now + data.expiresIn * 1000 }));
      setDigits(empty());
      setInfo($t('A new code is on its way. Earlier codes no longer work.'));
      focus(0);
    } catch (err) {
      setError(errorMessage(err, 'Could not send a new code. Please try again.'));
    } finally {
      setResending(false);
    }
  };

  const expired = state.expiresAt && expiresLeft === 0;

  return (
    <AuthShell title={$t('Check your email')} subtitle={$t('Enter the 6-digit code we sent to your email.')}>
      <div className="animate-step">
        <RecoverySteps current={verified ? 2 : 1} />
        <div className="flex items-center gap-3 rounded-xl bg-surface-2 border border-line px-3.5 py-3 mb-6">
          <span className="grid place-items-center size-9 rounded-lg bg-brand-soft text-brand shrink-0"><MailOpen className="size-[18px]" /></span>
          <div className="min-w-0 text-[13px]">
            <div className="text-ink-3">{$t('If an account exists, the code was sent to')}</div>
            <div className="font-semibold text-ink truncate" dir="ltr">{state.email}</div>
          </div>
          <Link to="/forgot-password" className="ms-auto text-[12.5px] font-semibold text-brand hover:underline shrink-0">{$t('Change')}</Link>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); verify(); }} noValidate className="animate-step-2">
          <fieldset disabled={busy || verified}>
            <legend className="label">{$t('Verification code')}</legend>
            <div key={shake} className={clsx('flex justify-between gap-2 sm:gap-2.5', shake > 0 && 'animate-shake')} dir="ltr">
              {digits.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => { refs.current[i] = el; }}
                  className="otp-box"
                  type="text" inputMode="numeric" pattern="[0-9]*" maxLength={LEN}
                  autoComplete={i === 0 ? 'one-time-code' : 'off'}
                  aria-label={$t('Digit {n} of 6', { n: i + 1 })}
                  aria-invalid={error ? 'true' : undefined}
                  data-filled={d ? 'true' : undefined}
                  value={d}
                  onChange={(e) => onChange(i, e)}
                  onKeyDown={(e) => onKeyDown(i, e)}
                  onPaste={(e) => onPaste(i, e)}
                  onFocus={(e) => e.target.select()}
                />
              ))}
            </div>
          </fieldset>

          <div className="mt-3 flex items-center gap-1.5 text-[12.5px]" aria-live="polite">
            <Clock3 className={clsx('size-3.5', expired ? 'text-rose-500' : 'text-ink-3')} />
            {expired
              ? <span className="text-rose-600 dark:text-rose-400 font-medium">{$t('This code has expired. Request a new one below.')}</span>
              : state.expiresAt
                ? <span className="text-ink-3">{$t('Code expires in')} <b className="text-ink-2 tabular-nums">{mmss(expiresLeft)}</b></span>
                : null}
          </div>

          <div className="mt-4 space-y-3">
            <Notice>{error}</Notice>
            <Notice tone="success">{verified ? $t('Code verified. Taking you to the next step…') : info}</Notice>
          </div>

          <Button type="submit" size="lg" className="w-full mt-5 hover:-translate-y-px" loading={busy} disabled={code.length !== LEN || verified} icon={ShieldCheck}>
            {busy ? $t('Verifying…') : $t('Verify code')}
          </Button>
        </form>

        <div className="mt-5 text-center text-[13px] text-ink-2">
          {$t("Didn't get the code?")}{' '}
          {resendLeft > 0 ? (
            <span className="text-ink-3">{$t('Resend in')} <b className="tabular-nums text-ink-2">{mmss(resendLeft)}</b></span>
          ) : (
            <button type="button" onClick={resend} disabled={resending} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline disabled:opacity-60">
              <RotateCw className={clsx('size-3.5', resending && 'animate-spin')} />{resending ? $t('Sending…') : $t('Resend code')}
            </button>
          )}
          <p className="mt-2 text-[12px] text-ink-3">{$t('Check your spam folder too. After 5 wrong attempts the code stops working.')}</p>
        </div>

        <p className="mt-6 text-[13px] text-center">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-brand font-semibold hover:underline"><ArrowLeft className="size-3.5" />{$t('Back to sign in')}</Link>
        </p>
      </div>
    </AuthShell>
  );
}
