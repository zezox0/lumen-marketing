import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, LogIn, CheckCircle2 } from 'lucide-react';
import { AuthShell } from './AuthShell';
import { Button, Field, Input } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { errorMessage } from '../../lib/api';
import { CodeStep } from './CodeStep';
import { t as $t } from '../../i18n';


const schema = z.object({ identifier: z.string().trim().min(1, 'Enter your email or username'), password: z.string().min(1, 'Enter your password') });

export default function Login() {
  const { user, login, verifyLogin } = useAuth();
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
        <CodeStep challenge={challenge} setChallenge={setChallenge} onVerify={async (code) => enter(await verifyLogin(challenge.challengeId, code))} resendUrl="/auth/login/resend" onBack={() => setChallenge(null)} />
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
