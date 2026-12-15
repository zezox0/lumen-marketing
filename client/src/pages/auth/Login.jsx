import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, LogIn, CheckCircle2, MailOpen, RotateCw, ArrowLeft } from 'lucide-react';
import { AuthShell } from './AuthShell';
import { Button, Field, Input } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { api, errorMessage } from '../../lib/api';
import { useCountdown, mmss } from './recovery';
import { t as $t } from '../../i18n';


const schema = z.object({ identifier: z.string().trim().min(1, 'Enter your email or username'), password: z.string().min(1, 'Enter your password') });

/** Second sign-in step for accounts with two-step verification: the code from the email. */
function CodeStep({ challenge, setChallenge, onDone, onBack }) {
  const { verifyLogin } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const resendLeft = useCountdown(challenge.resendAt);

  const verify = async (value = code) => {
    if (!/^\d{6}$/.test(value) || busy) return;
    setBusy(true); setError(null); setInfo(null);
    try {
      onDone(await verifyLogin(challenge.challengeId, value));
    } catch (err) {
      setError(errorMessage(err, 'That code is incorrect or has expired.'));
      setCode('');
      setBusy(false);
    }
  };
  const resend = async () => {
    setError(null); setInfo(null);
    try {
      const { data } = await api.post('/auth/login/resend', { challengeId: challenge.challengeId });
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
          <div className="text-ink-3">{$t('We sent a 6-digit sign-in code to')}</div>
          <div className="font-semibold text-ink truncate" dir="ltr">{challenge.email}</div>
        </div>
      </div>
      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 text-[13px]" role="alert">{error}</div>}
      {info && <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 text-[13px]" role="status">{info}</div>}
      <Field label={$t('Sign-in code')} htmlFor="code">
        <Input id="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} placeholder="••••••"
          className="text-center text-2xl font-bold tracking-[0.5em] h-14"
          value={code} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) verify(v); }} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length !== 6} icon={LogIn}>{$t('Verify and sign in')}</Button>
      <div className="flex items-center justify-between text-[13px]">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink"><ArrowLeft className="size-4 rtl:rotate-180" />{$t('Back')}</button>
        <button type="button" onClick={resend} disabled={resendLeft > 0} className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline disabled:text-ink-3 disabled:no-underline">
          <RotateCw className="size-3.5" />{resendLeft > 0 ? $t('Resend in {t}', { t: mmss(resendLeft) }) : $t('Resend code')}
        </button>
      </div>
    </form>
  );
}

export default function Login() {
  const { user, login } = useAuth();
  const { setTheme } = useTheme();
  const nav = useNavigate();
  const loc = useLocation();
  const [show, setShow] = useState(false);
  const [error, setError] = useState(null);
  const [challenge, setChallenge] = useState(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });
  if (user) return <Navigate to={user.role === 'CLIENT' ? '/portal' : '/'} replace />;

  const enter = (u) => {
    if (u.themePreference && u.themePreference !== 'system') setTheme(u.themePreference, { persist: false });
    nav(u.role === 'CLIENT' ? '/portal' : loc.state?.from ?? '/', { replace: true });
  };

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      const u = await login(v.identifier, v.password);
      if (u.twoFactor) return setChallenge({ ...u, resendAt: Date.now() + u.resendAfter * 1000 });
      enter(u);
    } catch (err) {
      setError(errorMessage(err, 'Sign-in failed'));
    }
  });

  if (challenge) {
    return (
      <AuthShell title={$t('Two-step verification')} subtitle={$t('Enter the code from your email to finish signing in.')}>
        <CodeStep challenge={challenge} setChallenge={setChallenge} onDone={enter} onBack={() => setChallenge(null)} />
      </AuthShell>
    );
  }

  return (
    <AuthShell title={$t("Welcome back")} subtitle={$t("Sign in to your marketing workspace.")}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {loc.state?.passwordReset && !error && <div className="animate-pop flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 text-[13px]" role="status"><CheckCircle2 className="size-4 shrink-0" />{$t('Your password was reset. Sign in with your new password.')}</div>}
        {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 text-[13px]" role="alert">{error}</div>}
        <Field label={$t("Email or username")} error={errors.identifier?.message} htmlFor="identifier">
          <Input id="identifier" autoComplete="username" autoFocus invalid={!!errors.identifier} {...register('identifier')} />
        </Field>
        <Field label={$t("Password")} error={errors.password?.message} htmlFor="password">
          <div className="relative">
            <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" className="pe-10" invalid={!!errors.password} {...register('password')} />
            <button type="button" onClick={() => setShow(!show)} className="absolute end-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink" aria-label={show ? $t("Hide password") : $t("Show password")}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
        </Field>
        <div className="flex justify-end"><Link to="/forgot-password" className="text-[13px] font-semibold text-brand hover:underline">{$t("Forgot password?")}</Link></div>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} icon={LogIn}>{$t("Sign in")}</Button>
        <p className="text-[13px] text-center text-ink-2">{$t("Don't have an account?")} <Link to="/register" className="font-semibold text-brand hover:underline">{$t("Create account")}</Link></p>
      </form>
    </AuthShell>
  );
}
