import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, PartyPopper, LinkIcon, Building2 } from 'lucide-react';
import clsx from 'clsx';
import { AuthShell } from './AuthShell';
import { strength } from './recovery';
import { Button, Field, Input, Spinner, Badge } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { t as $t, getLang } from '../../i18n';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name'),
  username: z.string().trim().min(3, 'At least 3 characters').regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, dash and underscore only'),
  jobTitle: z.string().trim().max(128).optional(),
  password: z.string().min(10, 'Password must be at least 10 characters').regex(/[a-z]/, 'Password needs a lowercase letter').regex(/[A-Z]/, 'Password needs an uppercase letter').regex(/\d/, 'Password needs a number'),
  confirm: z.string(),
}).refine((d) => d.password === d.confirm, { message: 'Passwords do not match', path: ['confirm'] });

const ROLE_LABEL = { ADMIN: 'Administrator', MANAGER: 'Manager', EMPLOYEE: 'Employee' };

/** /invite/:token: someone invited by email picks a username and password and is in, no approval needed. */
export default function AcceptInvite() {
  const { token } = useParams();
  const { user, adoptSession, logout } = useAuth();
  const nav = useNavigate();
  const [invite, setInvite] = useState(null);
  const [show, setShow] = useState(false);
  const [error, setError] = useState(null);
  const { register, handleSubmit, watch, setError: setFieldError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });
  useEffect(() => { api.get(`/auth/invite/${encodeURIComponent(token)}`).then((r) => setInvite(r.data)).catch(() => setInvite({ valid: false })); }, [token]);
  const pw = watch('password');
  const [label, color, level] = strength(pw);
  const err = (k) => (errors[k]?.message ? $t(errors[k].message) : undefined);

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      const { confirm, ...body } = v;
      const { data } = await api.post(`/auth/invite/${encodeURIComponent(token)}/accept`, { ...body, jobTitle: body.jobTitle || undefined, language: getLang() });
      await adoptSession(data);
      nav('/?welcome=1', { replace: true });
    } catch (e) {
      Object.entries(fieldErrors(e)).forEach(([k, m]) => setFieldError(k, { message: m }));
      setError(errorMessage(e));
    }
  });

  if (!invite) return <AuthShell title={$t('Opening your invitation…')}><Spinner /></AuthShell>;
  if (!invite.valid) {
    return (
      <AuthShell title={$t('This invitation can’t be used')} subtitle={$t('It was already used, cancelled, or it expired after 7 days.')}>
        <div className="card p-5 flex gap-3"><LinkIcon className="size-5 text-amber-500 shrink-0" /><p className="text-[13.5px] text-ink-2">{$t('Ask the person who invited you to send a new invitation.')}</p></div>
        <Link to="/login" className="mt-6 block"><Button size="lg" className="w-full">{$t('Go to sign in')}</Button></Link>
      </AuthShell>
    );
  }
  if (user) {
    return (
      <AuthShell title={$t('You are signed in as someone else')} subtitle={$t('Sign out first, then open the invitation link again.')}>
        <Button size="lg" className="w-full" onClick={() => logout()}>{$t('Sign out')}</Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell wide title={$t('Join {company}', { company: invite.company })} subtitle={invite.invitedBy ? $t('{name} invited you. Choose how you’ll sign in.', { name: invite.invitedBy }) : $t('Choose how you’ll sign in.')}>
      <form onSubmit={submit} className="space-y-4 animate-step" noValidate>
        <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-brand-soft to-surface-2 border border-line px-4 py-3.5">
          <span className="grid place-items-center size-10 rounded-xl bg-brand text-white shrink-0"><PartyPopper className="size-5" /></span>
          <div className="min-w-0 flex-1 text-[13px]">
            <div className="font-bold text-ink flex items-center gap-1.5"><Building2 className="size-3.5" />{invite.company}</div>
            <div className="text-ink-3 truncate" dir="ltr">{invite.email}</div>
          </div>
          <Badge tone="brand">{$t(ROLE_LABEL[invite.role] ?? invite.role)}</Badge>
        </div>
        {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 text-[13px]" role="alert">{error}</div>}
        <Field label={$t('Full name')} required error={err('fullName')} htmlFor="fullName"><Input id="fullName" autoComplete="name" autoFocus invalid={!!errors.fullName} {...register('fullName')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={$t('Username')} required error={err('username')} htmlFor="username"><Input id="username" autoComplete="username" dir="ltr" invalid={!!errors.username} {...register('username')} /></Field>
          <Field label={$t('Job title')} hint={$t('Optional')} htmlFor="jobTitle"><Input id="jobTitle" autoComplete="organization-title" {...register('jobTitle')} /></Field>
        </div>
        <Field label={$t('Password')} required error={err('password')} htmlFor="password">
          <div className="relative">
            <Input id="password" type={show ? 'text' : 'password'} autoComplete="new-password" dir="ltr" className="pe-10" invalid={!!errors.password} {...register('password')} />
            <button type="button" onClick={() => setShow(!show)} className="absolute end-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink" aria-label={$t(show ? 'Hide password' : 'Show password')}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
          {pw && <div className="mt-2 flex items-center gap-2"><div className="flex-1 grid grid-cols-3 gap-1">{[1, 2, 3].map((i) => <span key={i} className={clsx('h-1.5 rounded-full', i <= level ? color : 'bg-surface-3')} />)}</div><span className="text-[11.5px] text-ink-3">{$t('Password strength')}: <b className="text-ink-2">{$t(label)}</b></span></div>}
        </Field>
        <Field label={$t('Confirm password')} required error={err('confirm')} htmlFor="confirm"><Input id="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" dir="ltr" invalid={!!errors.confirm} {...register('confirm')} /></Field>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} icon={PartyPopper}>{$t('Join {company}', { company: invite.company })}</Button>
      </form>
    </AuthShell>
  );
}
