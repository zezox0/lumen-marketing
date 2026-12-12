import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, UserPlus, MailCheck, Lock } from 'lucide-react';
import clsx from 'clsx';
import { AuthShell } from './AuthShell';
import { strength } from './recovery';
import { Button, Field, Input, Checkbox, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { t as $t, getLang } from '../../i18n';


const schema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name'),
    email: z.string().trim().email('Enter a valid email'),
    username: z.string().trim().min(3, 'At least 3 characters').regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, dash and underscore only'),
    company: z.string().trim().max(160).optional(),
    jobTitle: z.string().trim().max(128).optional(),
    password: z.string().min(10, 'Password must be at least 10 characters').regex(/[a-z]/, 'Password needs a lowercase letter').regex(/[A-Z]/, 'Password needs an uppercase letter').regex(/\d/, 'Password needs a number'),
    confirm: z.string(),
    acceptTerms: z.literal(true, { message: 'You must accept the terms to continue' }),
  })
  .refine((d) => d.password === d.confirm, { message: 'Passwords do not match', path: ['confirm'] });

export default function Register() {
  const { user } = useAuth();
  const [info, setInfo] = useState(null);
  const [show, setShow] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const { register, handleSubmit, watch, setValue, setError: setFieldError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { acceptTerms: false } });
  useEffect(() => { api.get('/auth/public').then((r) => setInfo(r.data)).catch(() => setInfo({ allowSignup: true })); }, []);
  if (user) return <Navigate to={user.role === 'CLIENT' ? '/portal' : '/'} replace />;

  const pw = watch('password');
  const [label, color, level] = strength(pw);
  const accept = watch('acceptTerms');
  const err = (k) => (errors[k]?.message ? $t(errors[k].message) : undefined);

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      const { confirm, ...body } = v;
      await api.post('/auth/register', { ...body, company: body.company || null, jobTitle: body.jobTitle || null, language: getLang() });
      setDone(true);
    } catch (e) {
      Object.entries(fieldErrors(e)).forEach(([k, m]) => setFieldError(k, { message: m }));
      setError(errorMessage(e));
    }
  });

  if (!info) return <AuthShell title={$t('Create your account')}><Spinner /></AuthShell>;
  if (!info.allowSignup) {
    return (
      <AuthShell title={$t('Sign-up is closed')} subtitle={$t('Ask your administrator to create an account for you.')}>
        <div className="card p-5 flex gap-3"><Lock className="size-5 text-amber-500 shrink-0" /><p className="text-[13.5px] text-ink-2">{$t('Sign-up is currently closed. Ask your administrator for an invitation.')}</p></div>
        <Link to="/login" className="mt-6 block"><Button size="lg" className="w-full">{$t('Go to sign in')}</Button></Link>
      </AuthShell>
    );
  }
  if (done) {
    return (
      <AuthShell title={$t('Request sent')}>
        <div className="card p-5 flex gap-3"><MailCheck className="size-5 text-emerald-500 shrink-0" /><p className="text-[13.5px] text-ink-2">{$t('An administrator will review your request. You will be able to sign in as soon as it is approved.')}</p></div>
        <Link to="/login" className="mt-6 block"><Button size="lg" className="w-full">{$t('Go to sign in')}</Button></Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell wide title={$t('Create your account')} subtitle={$t('Request access to your team’s marketing workspace.')}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 text-[13px]" role="alert">{error}</div>}
        <Field label={$t("Full name")} required error={err('fullName')} htmlFor="fullName"><Input id="fullName" autoComplete="name" autoFocus invalid={!!errors.fullName} {...register('fullName')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={$t("Email")} required error={err('email')} htmlFor="email"><Input id="email" type="email" autoComplete="email" dir="ltr" invalid={!!errors.email} {...register('email')} /></Field>
          <Field label={$t("Username")} required error={err('username')} htmlFor="username"><Input id="username" autoComplete="username" dir="ltr" invalid={!!errors.username} {...register('username')} /></Field>
          <Field label={$t("Company / team")} hint={$t("Optional")} htmlFor="company"><Input id="company" autoComplete="organization" {...register('company')} /></Field>
          <Field label={$t("Job title")} hint={$t("Optional")} htmlFor="jobTitle"><Input id="jobTitle" autoComplete="organization-title" {...register('jobTitle')} /></Field>
        </div>
        <Field label={$t("Password")} required error={err('password')} htmlFor="password">
          <div className="relative">
            <Input id="password" type={show ? 'text' : 'password'} autoComplete="new-password" dir="ltr" className="pe-10" invalid={!!errors.password} {...register('password')} />
            <button type="button" onClick={() => setShow(!show)} className="absolute end-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink" aria-label={$t(show ? 'Hide password' : 'Show password')}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
          {pw && (
            <div className="mt-2 flex items-center gap-2" aria-live="polite">
              <div className="flex-1 grid grid-cols-3 gap-1">{[1, 2, 3].map((i) => <span key={i} className={clsx('h-1.5 rounded-full', i <= level ? color : 'bg-surface-3')} />)}</div>
              <span className="text-[11.5px] text-ink-3">{$t('Password strength')}: <b className="text-ink-2">{$t(label)}</b></span>
            </div>
          )}
        </Field>
        <Field label={$t("Confirm password")} required error={err('confirm')} htmlFor="confirm"><Input id="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" dir="ltr" invalid={!!errors.confirm} {...register('confirm')} /></Field>
        <div>
          <Checkbox checked={accept} onChange={(v) => setValue('acceptTerms', v, { shouldValidate: true })} label={$t("I agree to the terms of use and privacy policy")} />
          {errors.acceptTerms && <p className="mt-1 text-[12px] text-rose-500" role="alert">{err('acceptTerms')}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} icon={UserPlus}>{$t('Create account')}</Button>
        <p className="text-[13px] text-center text-ink-2">{$t('Already have an account?')} <Link to="/login" className="font-semibold text-brand hover:underline">{$t('Sign in')}</Link></p>
      </form>
    </AuthShell>
  );
}
