import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, Send, ShieldCheck, Clock3 } from 'lucide-react';
import { AuthShell } from './AuthShell';
import { RecoverySteps, Notice, recovery, EMAIL_RE } from './recovery';
import { Button, Field, Input } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { t as $t } from '../../i18n';

/** Step 1 of 3: ask for the account email and send a 6-digit code. */
export default function ForgotPassword() {
  const nav = useNavigate();
  const [email, setEmail] = useState(() => recovery.get().email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!value) return setFieldError($t('Enter your email address'));
    if (!EMAIL_RE.test(value)) return setFieldError($t('Enter a valid email address'));
    setBusy(true); setError(null); setFieldError(null);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: value });
      const now = Date.now();
      recovery.clear();
      recovery.set({ email: value, resendAt: now + data.resendAfter * 1000, expiresAt: now + data.expiresIn * 1000 });
      nav('/verify-code');
    } catch (err) {
      setError(errorMessage(err, 'Could not send the code. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={$t('Forgot your password?')} subtitle={$t("No problem. We'll email you a code to reset it.")}>
      <div className="animate-step">
        <RecoverySteps current={0} />
        <ul className="mb-6 space-y-2.5 text-[13px] text-ink-2">
          <li className="flex gap-2.5"><Mail className="size-4 text-brand shrink-0 mt-0.5" />{$t('Enter the email address on your account.')}</li>
          <li className="flex gap-2.5"><ShieldCheck className="size-4 text-brand shrink-0 mt-0.5" />{$t("We'll send a 6-digit verification code to that address.")}</li>
          <li className="flex gap-2.5"><Clock3 className="size-4 text-brand shrink-0 mt-0.5" />{$t('Enter the code within 5 minutes, then choose a new password.')}</li>
        </ul>
        <form onSubmit={submit} className="space-y-4 animate-step-2" noValidate>
          <Notice>{error}</Notice>
          <Field label={$t('Email address')} htmlFor="email" error={fieldError}>
            <div className="relative">
              <Mail className="size-4 text-ink-3 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="email" type="email" inputMode="email" autoComplete="email" dir="ltr" autoFocus
                placeholder="name@company.com" className="ps-9" invalid={!!fieldError}
                value={email} onChange={(e) => { setEmail(e.target.value); setFieldError(null); }}
              />
            </div>
          </Field>
          <Button type="submit" size="lg" className="w-full hover:-translate-y-px hover:shadow-md" loading={busy} icon={Send}>
            {busy ? $t('Sending code…') : $t('Send verification code')}
          </Button>
        </form>
        <p className="mt-6 text-[13px] text-center">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-brand font-semibold hover:underline"><ArrowLeft className="size-3.5" />{$t('Back to sign in')}</Link>
        </p>
      </div>
    </AuthShell>
  );
}
