import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, UserPlus, MailCheck, Building2, UserRound, ArrowLeft, CheckCircle2, XCircle, Loader2, ArrowRight, Rocket } from 'lucide-react';
import clsx from 'clsx';
import { AuthShell } from './AuthShell';
import { CodeStep } from './CodeStep';
import { strength } from './recovery';
import { Button, Field, Input, Checkbox } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { t as $t, getLang } from '../../i18n';

const passwordRule = z.string().min(10, 'Password must be at least 10 characters').regex(/[a-z]/, 'Password needs a lowercase letter').regex(/[A-Z]/, 'Password needs an uppercase letter').regex(/\d/, 'Password needs a number');
const common = {
  fullName: z.string().trim().min(2, 'Enter your full name'),
  email: z.string().trim().email('Enter a valid email'),
  username: z.string().trim().min(3, 'At least 3 characters').regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, dash and underscore only'),
  jobTitle: z.string().trim().max(128).optional(),
  password: passwordRule,
  confirm: z.string(),
  acceptTerms: z.literal(true, { message: 'You must accept the terms to continue' }),
};
const match = (d) => d.password === d.confirm;
const SCHEMAS = {
  owner: z.object({ companyName: z.string().trim().min(2, 'Enter your company name').max(160), ...common }).refine(match, { message: 'Passwords do not match', path: ['confirm'] }),
  employee: z.object({ companyCode: z.string().trim().min(7, 'Enter the company code'), ...common }).refine(match, { message: 'Passwords do not match', path: ['confirm'] }),
};

/** Formats as the user types: "k7qm4x" → "K7QM-4X". */
const formatCode = (v) => {
  const c = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
};

function TypeCard({ icon: Icon, title, text, points, onClick, tone }) {
  return (
    <button type="button" onClick={onClick}
      className={clsx('group w-full text-start rounded-2xl border border-line bg-surface p-5 transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-brand',
        tone === 'brand' ? 'hover:border-brand/50' : 'hover:border-teal-500/50')}>
      <div className="flex items-start gap-4">
        <span className={clsx('grid place-items-center size-12 rounded-xl shrink-0', tone === 'brand' ? 'bg-brand-soft text-brand' : 'bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-300')}><Icon className="size-6" /></span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2"><span className="font-extrabold text-[16px] text-ink">{title}</span><ArrowRight className="size-4 text-ink-3 transition-transform group-hover:translate-x-1 rtl:group-hover:-translate-x-1" /></div>
          <p className="mt-1 text-[13px] text-ink-2 leading-relaxed">{text}</p>
          <ul className="mt-3 space-y-1.5">{points.map((p) => <li key={p} className="flex items-center gap-2 text-[12.5px] text-ink-2"><CheckCircle2 className={clsx('size-3.5 shrink-0', tone === 'brand' ? 'text-brand' : 'text-teal-500')} />{p}</li>)}</ul>
        </div>
      </div>
    </button>
  );
}

/** Live check of the company code: shows the company's name before the person submits. */
function useCompanyLookup(code) {
  const [state, setState] = useState({ status: 'idle' });
  useEffect(() => {
    const clean = code?.replace(/[^A-Z0-9]/gi, '') ?? '';
    if (clean.length < 7) { setState({ status: 'idle' }); return undefined; }
    setState({ status: 'loading' });
    const t = setTimeout(() => {
      api.get(`/auth/company-code/${encodeURIComponent(code)}`)
        .then((r) => setState(r.data.accepting ? { status: 'found', name: r.data.name } : { status: 'closed', name: r.data.name }))
        .catch((e) => setState({ status: e?.response?.status === 404 ? 'missing' : 'idle' }));
    }, 400);
    return () => clearTimeout(t);
  }, [code]);
  return state;
}

export default function Register() {
  const { user, adoptSession } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const presetCode = params.get('code');
  const [type, setType] = useState(presetCode ? 'employee' : null);

  if (user) return <Navigate to={user.role === 'CLIENT' ? '/portal' : '/'} replace />;
  if (!type) {
    return (
      <AuthShell wide title={$t('Create your account')} subtitle={$t('How will you use Lumen?')}>
        <div className="space-y-3 animate-step">
          <TypeCard tone="brand" icon={Building2} onClick={() => setType('owner')} title={$t('I own a company')}
            text={$t('Create a private workspace for your company and bring your team in.')}
            points={[$t('Your own campaigns, clients and budgets'), $t('Invite employees by email or share a join code'), $t('You approve who joins')]} />
          <TypeCard tone="teal" icon={UserRound} onClick={() => setType('employee')} title={$t('I work for a company')}
            text={$t('Join your company’s workspace with the code your manager gave you.')}
            points={[$t('Ask your manager for the company code'), $t('The owner approves your request'), $t('Got an email invitation? Just open its link')]} />
          <p className="pt-2 text-[13px] text-center text-ink-2">{$t('Already have an account?')} <Link to="/login" className="font-semibold text-brand hover:underline">{$t('Sign in')}</Link></p>
        </div>
      </AuthShell>
    );
  }
  return <RegisterForm key={type} type={type} presetCode={presetCode} onBack={() => setType(null)} onSignedIn={async (data) => { await adoptSession(data); nav('/?welcome=1', { replace: true }); }} />;
}

function RegisterForm({ type, presetCode, onBack, onSignedIn }) {
  const [show, setShow] = useState(false);
  const [error, setError] = useState(null);
  const [joined, setJoined] = useState(null);
  const [challenge, setChallenge] = useState(null);
  const { register, handleSubmit, watch, setValue, setError: setFieldError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(SCHEMAS[type]),
    defaultValues: { acceptTerms: false, companyCode: presetCode ? formatCode(presetCode) : '' },
  });
  const owner = type === 'owner';
  const pw = watch('password');
  const [label, color, level] = strength(pw);
  const accept = watch('acceptTerms');
  const code = watch('companyCode');
  const lookup = useCompanyLookup(owner ? null : code);
  const err = (k) => (errors[k]?.message ? $t(errors[k].message) : undefined);

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      const { confirm, ...body } = v;
      const { data } = await api.post('/auth/register', { ...body, accountType: type, jobTitle: body.jobTitle || null, language: getLang() });
      if (data.verify) setChallenge({ ...data, resendAt: Date.now() + data.resendAfter * 1000 });
      else setJoined(data.company);
    } catch (e) {
      Object.entries(fieldErrors(e)).forEach(([k, m]) => setFieldError(k, { message: m }));
      setError(errorMessage(e));
    }
  });

  if (challenge) {
    return (
      <AuthShell title={$t('Confirm your email')} subtitle={$t('One last step: enter the code we emailed you to open your company workspace.')}>
        <CodeStep challenge={challenge} setChallenge={setChallenge} intro="We sent a 6-digit confirmation code to" submitLabel="Confirm and create my company"
          resendUrl="/auth/register/resend" onBack={() => setChallenge(null)}
          onVerify={async (c) => { const { data } = await api.post('/auth/register/verify', { challengeId: challenge.challengeId, code: c }); await onSignedIn(data); }} />
      </AuthShell>
    );
  }
  if (joined) {
    return (
      <AuthShell title={$t('Request sent')}>
        <div className="card p-5 flex gap-3 animate-pop"><MailCheck className="size-5 text-emerald-500 shrink-0" />
          <p className="text-[13.5px] text-ink-2">{$t('Your request to join {company} was sent. The owner will review it, and you can sign in as soon as it is approved.', { company: joined })}</p></div>
        <Link to="/login" className="mt-6 block"><Button size="lg" className="w-full">{$t('Go to sign in')}</Button></Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell wide title={owner ? $t('Create your company') : $t('Join your company')} subtitle={owner ? $t('Your workspace is private: only people you invite or approve can see it.') : $t('Enter the code your company gave you. The owner approves new members.')}>
      <form onSubmit={submit} className="space-y-4 animate-step" noValidate>
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-3 hover:text-ink"><ArrowLeft className="size-4" />{$t('Change account type')}</button>
        {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 text-[13px]" role="alert">{error}</div>}

        {owner ? (
          <Field label={$t('Company name')} required error={err('companyName')} htmlFor="companyName">
            <Input id="companyName" autoComplete="organization" autoFocus invalid={!!errors.companyName} {...register('companyName')} />
          </Field>
        ) : (
          <Field label={$t('Company code')} required error={err('companyCode')} htmlFor="companyCode" hint={$t('Looks like K7QM-4XRP')}>
            <div className="relative" dir="ltr">
              <Input id="companyCode" dir="ltr" autoFocus={!presetCode} autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX" className="font-mono tracking-[0.2em] uppercase pe-10"
                invalid={!!errors.companyCode || lookup.status === 'missing'} {...register('companyCode', { onChange: (e) => setValue('companyCode', formatCode(e.target.value)) })} />
              <span className="absolute end-3 top-1/2 -translate-y-1/2">
                {lookup.status === 'loading' && <Loader2 className="size-4 animate-spin text-ink-3" />}
                {lookup.status === 'found' && <CheckCircle2 className="size-4 text-emerald-500" />}
                {['missing', 'closed'].includes(lookup.status) && <XCircle className="size-4 text-rose-500" />}
              </span>
            </div>
            {lookup.status === 'found' && <p className="mt-1.5 text-[12.5px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 animate-pop"><Building2 className="size-3.5" />{$t('You are joining {company}', { company: lookup.name })}</p>}
            {lookup.status === 'missing' && <p className="mt-1.5 text-[12.5px] text-rose-500">{$t('No company uses this code. Check it with the company owner.')}</p>}
            {lookup.status === 'closed' && <p className="mt-1.5 text-[12.5px] text-amber-600">{$t('{company} is not accepting join requests right now. Ask the owner for an email invitation.', { company: lookup.name })}</p>}
          </Field>
        )}

        <Field label={$t('Full name')} required error={err('fullName')} htmlFor="fullName"><Input id="fullName" autoComplete="name" autoFocus={!!presetCode} invalid={!!errors.fullName} {...register('fullName')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={$t('Email')} required error={err('email')} htmlFor="email"><Input id="email" type="email" autoComplete="email" dir="ltr" invalid={!!errors.email} {...register('email')} /></Field>
          <Field label={$t('Username')} required error={err('username')} htmlFor="username"><Input id="username" autoComplete="username" dir="ltr" invalid={!!errors.username} {...register('username')} /></Field>
        </div>
        <Field label={$t('Job title')} hint={$t('Optional')} htmlFor="jobTitle"><Input id="jobTitle" autoComplete="organization-title" placeholder={owner ? $t('e.g. Founder & CEO') : $t('e.g. Content Creator')} {...register('jobTitle')} /></Field>
        <Field label={$t('Password')} required error={err('password')} htmlFor="password">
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
        <Field label={$t('Confirm password')} required error={err('confirm')} htmlFor="confirm"><Input id="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" dir="ltr" invalid={!!errors.confirm} {...register('confirm')} /></Field>
        <div>
          <Checkbox checked={accept} onChange={(v) => setValue('acceptTerms', v, { shouldValidate: true })} label={$t('I agree to the terms of use and privacy policy')} />
          {errors.acceptTerms && <p className="mt-1 text-[12px] text-rose-500" role="alert">{err('acceptTerms')}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} icon={owner ? Rocket : UserPlus} disabled={!owner && ['missing', 'closed'].includes(lookup.status)}>
          {owner ? $t('Create my company') : $t('Send join request')}
        </Button>
        <p className="text-[13px] text-center text-ink-2">{$t('Already have an account?')} <Link to="/login" className="font-semibold text-brand hover:underline">{$t('Sign in')}</Link></p>
      </form>
    </AuthShell>
  );
}
