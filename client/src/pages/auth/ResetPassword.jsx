import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Check, X, ArrowLeft } from 'lucide-react';
import clsx from 'clsx';
import { AuthShell } from './AuthShell';
import { RecoverySteps, Notice, recovery, strength, PASSWORD_RULES, useCountdown } from './recovery';
import { Button, Field, Input } from '../../components/ui';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { t as $t } from '../../i18n';

function PasswordInput({ id, value, onChange, show, onToggle, invalid, autoFocus }) {
  return (
    <div className="relative">
      <Input id={id} type={show ? 'text' : 'password'} autoComplete="new-password" dir="ltr" className="pe-10" invalid={invalid} autoFocus={autoFocus} value={value} onChange={onChange} />
      <button type="button" onClick={onToggle} className="absolute end-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink transition-colors" aria-label={show ? $t('Hide password') : $t('Show password')}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function SuccessMark() {
  return (
    <div className="relative mx-auto size-20 grid place-items-center">
      <span className="ring-out absolute inset-0 rounded-full bg-emerald-400/40" />
      <span className="animate-pop relative grid place-items-center size-20 rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/30">
        <svg viewBox="0 0 24 24" className="size-10 text-white" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path className="check-draw" d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    </div>
  );
}

/** Step 3 of 3: choose a new password using the token from a verified code. */
export default function ResetPassword() {
  const nav = useNavigate();
  const toast = useToast();
  const [{ resetToken, resetExpiresAt }] = useState(recovery.get);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const left = useCountdown(resetExpiresAt);

  if (!resetToken && !done) return <Navigate to="/forgot-password" replace />;

  const [label, color, level] = strength(pw);
  const rulesOk = PASSWORD_RULES.every((r) => r.test(pw));
  const mismatch = pw2.length > 0 && pw !== pw2;
  const expired = resetExpiresAt && left === 0 && !done;

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (!rulesOk) return setError($t('Your new password does not meet all the requirements yet.'));
    if (pw !== pw2) return setError($t('Passwords do not match'));
    setBusy(true); setError(null);
    try {
      await api.post('/auth/reset-password', { token: resetToken, newPassword: pw });
      recovery.clear();
      setDone(true);
      setTimeout(() => {
        toast.success($t('Password updated'), $t('You can now sign in with your new password.'));
        nav('/login', { replace: true, state: { passwordReset: true } });
      }, 1900);
    } catch (err) {
      setError(fieldErrors(err).newPassword ?? errorMessage(err));
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthShell title={$t('Password changed')} subtitle={$t('Your account is secure again.')}>
        <div className="animate-step text-center">
          <RecoverySteps current={3} />
          <SuccessMark />
          <p className="mt-6 text-[14px] text-ink-2">{$t('Your password was changed and you were signed out of all devices.')}</p>
          <p className="mt-1 text-[13px] text-ink-3">{$t('Taking you to sign in…')}</p>
          <Button size="lg" className="w-full mt-6" onClick={() => nav('/login', { replace: true, state: { passwordReset: true } })}>{$t('Sign in now')}</Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={$t('Choose a new password')} subtitle={$t('Make it strong and different from passwords you use elsewhere.')}>
      <div className="animate-step">
        <RecoverySteps current={2} />
        {expired ? (
          <div className="space-y-4">
            <Notice>{$t('This reset session has expired. Please request a new code.')}</Notice>
            <Button size="lg" className="w-full" onClick={() => { recovery.clear(); nav('/forgot-password'); }}>{$t('Request a new code')}</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4 animate-step-2" noValidate>
            <Notice>{error}</Notice>
            <Field label={$t('New password')} htmlFor="pw">
              <PasswordInput id="pw" value={pw} onChange={(e) => { setPw(e.target.value); setError(null); }} show={show} onToggle={() => setShow(!show)} invalid={touched && !rulesOk} autoFocus />
              <div className={clsx('grid transition-all duration-300', pw ? 'grid-rows-[1fr] opacity-100 mt-2' : 'grid-rows-[0fr] opacity-0')}>
                <div className="overflow-hidden">
                  <div className="flex items-center gap-2" aria-live="polite">
                    <div className="flex-1 grid grid-cols-3 gap-1">{[1, 2, 3].map((i) => <span key={i} className={clsx('h-1.5 rounded-full transition-colors duration-300', i <= level ? color : 'bg-surface-3')} />)}</div>
                    <span className="text-[11.5px] text-ink-3">{$t('Password strength')}: <b className="text-ink-2">{$t(label)}</b></span>
                  </div>
                </div>
              </div>
            </Field>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-surface-2 border border-line px-3.5 py-3" aria-label={$t('Password requirements')}>
              {PASSWORD_RULES.map((r) => {
                const ok = r.test(pw);
                return (
                  <li key={r.label} className={clsx('flex items-center gap-2 text-[12.5px] transition-colors duration-200', ok ? 'text-emerald-600 dark:text-emerald-400' : touched ? 'text-rose-600 dark:text-rose-400' : 'text-ink-3')}>
                    <span className={clsx('grid place-items-center size-4 rounded-full transition-all duration-200', ok ? 'bg-emerald-500 text-white scale-100' : 'bg-surface-3 text-ink-3')}>
                      {ok ? <Check className="size-3" strokeWidth={3} /> : <X className="size-2.5" strokeWidth={3} />}
                    </span>
                    {$t(r.label)}
                  </li>
                );
              })}
            </ul>

            <Field label={$t('Confirm new password')} htmlFor="pw2" error={mismatch ? $t('Passwords do not match') : null}>
              <PasswordInput id="pw2" value={pw2} onChange={(e) => { setPw2(e.target.value); setError(null); }} show={show} onToggle={() => setShow(!show)} invalid={mismatch} />
              {pw2 && !mismatch && pw === pw2 && <p className="mt-1 text-[12px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 animate-fade"><Check className="size-3.5" />{$t('Passwords match')}</p>}
            </Field>

            <Button type="submit" size="lg" className="w-full hover:-translate-y-px" loading={busy} icon={KeyRound}>
              {busy ? $t('Updating password…') : $t('Update password')}
            </Button>
          </form>
        )}
        <p className="mt-6 text-[13px] text-center">
          <Link to="/login" onClick={() => recovery.clear()} className="inline-flex items-center gap-1.5 text-brand font-semibold hover:underline"><ArrowLeft className="size-3.5" />{$t('Back to sign in')}</Link>
        </p>
      </div>
    </AuthShell>
  );
}
