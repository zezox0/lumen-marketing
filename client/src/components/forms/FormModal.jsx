import { useEffect, useMemo, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import { Modal, Button, Field, Input, Select, Textarea, Toggle, DateInput } from '../ui';
import { errorMessage, fieldErrors } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { t as $t } from '../../i18n';
import { tx } from '../../i18n';


/**
 * Declarative form-in-a-modal built on react-hook-form + zod.
 * fields: [{ name, label, type, required, options, span, placeholder, hint, min, max, hidden }]
 * types: text | email | url | number | money | date | datetime | textarea | select | toggle | multi | password
 * The client schema mirrors the basics; the server re-validates everything.
 */
const MORE = '__more__';

function buildSchema(fields, refine) {
  const shape = {};
  for (const f of fields) {
    if (f.hidden) continue;
    let s;
    const req = (m = `${tx(f.label)}: ${tx('Required')}`) => f.required;
    switch (f.type) {
      case 'email': s = z.string().trim().refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email'); break;
      case 'url': s = z.string().trim().refine((v) => !v || /^https?:\/\/.+\..+/.test(v), 'Enter a full URL starting with https://'); break;
      case 'number': case 'money':
        s = z.union([z.string(), z.number()]).refine((v) => v === '' || v == null || (!Number.isNaN(Number(v)) && (f.min == null || Number(v) >= f.min) && (f.max == null || Number(v) <= f.max)), f.min != null && f.max != null ? `Must be between ${f.min} and ${f.max}` : 'Enter a valid number');
        break;
      case 'toggle': s = z.boolean(); break;
      case 'multi': s = z.array(z.any()); break;
      case 'password': s = z.string().refine((v) => !v || (v.length >= 10 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v)), 'At least 10 characters with upper, lower case and a number'); break;
      default: s = z.union([z.string(), z.number()]).transform((v) => (v == null ? '' : String(v)));
    }
    if (req()) s = s.refine((v) => !(v === '' || v == null || (Array.isArray(v) && f.minItems && v.length < f.minItems)), `${tx(f.label)}: ${tx('Required')}`);
    shape[f.name] = s.optional().nullable();
    if (req()) shape[f.name] = s;
  }
  let schema = z.object(shape).passthrough();
  if (refine) schema = schema.superRefine(refine);
  return schema;
}

export function FormModal({ open, onClose, title, subtitle, icon, fields, defaultValues, onSubmit, submitLabel = 'Save', size = 'lg', refine, successMessage, successAction, children }) {
  const toast = useToast();
  const schema = useMemo(() => buildSchema(fields, refine), [fields, refine]);
  const { register, handleSubmit, control, reset, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues });
  const [formError, setFormError] = useState(null);

  useEffect(() => { if (open) { reset(defaultValues); setFormError(null); setShowMore(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fields marked `advanced` sit behind a "More details" toggle so the form opens short. It opens by
  // itself when one of those fields has an error, so a problem is never hidden.
  const [showMore, setShowMore] = useState(false);
  const shown = fields.filter((f) => !f.hidden);
  const advancedCount = shown.filter((f) => f.advanced).length;
  const advancedError = shown.some((f) => f.advanced && errors[f.name]);
  const moreOpen = showMore || advancedError;
  const visible = advancedCount
    ? [...shown.filter((f) => !f.advanced), { name: MORE }, ...(moreOpen ? shown.filter((f) => f.advanced) : [])]
    : shown;

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    const payload = {};
    for (const f of fields) {
      if (f.hidden || f.readOnly) continue;
      let v = values[f.name];
      if (['number', 'money'].includes(f.type)) v = v === '' || v == null ? null : Number(v);
      if (['select'].includes(f.type) && f.numeric) v = v === '' || v == null ? null : Number(v);
      if (f.type === 'password' && !v) continue;
      if (f.type === 'datetime' && v) v = new Date(v).toISOString();
      payload[f.name] = v === '' && f.type !== 'select' ? null : v === '' ? null : v;
    }
    try {
      const out = await onSubmit(payload);
      if (successMessage) toast.success(successMessage, undefined, successAction ? { action: successAction(out) } : undefined);
      onClose();
    } catch (err) {
      const fe = fieldErrors(err);
      Object.entries(fe).forEach(([k, m]) => setError(k, { message: m }));
      setFormError(errorMessage(err));
    }
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      size={size}
      footer={<><Button variant="secondary" onClick={onClose}>{$t("Cancel")}</Button><Button onClick={submit} loading={isSubmitting}>{submitLabel}</Button></>}
    >
      <form onSubmit={submit} noValidate>
        {formError && <div className="mb-4 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2.5 text-[13px] text-rose-700 dark:text-rose-300" role="alert">{formError}</div>}
        <div className="grid gap-4 sm:grid-cols-2">
          {visible.map((f) => {
            if (f.name === MORE) {
              return (
                <button key={MORE} type="button" onClick={() => setShowMore((v) => !v)} aria-expanded={moreOpen}
                  className="sm:col-span-2 flex items-center justify-between gap-2 rounded-xl border border-dashed border-line-strong px-3.5 h-11 text-[13px] font-semibold text-ink-2 hover:bg-surface-3 hover:text-ink transition-colors">
                  <span>{moreOpen ? $t('Hide extra details') : $t('More details (optional)')}{!moreOpen && <span className="ms-2 font-normal text-ink-3">{$t('{n} more fields', { n: advancedCount })}</span>}</span>
                  <ChevronDown className={clsx('size-4 transition-transform', moreOpen && 'rotate-180')} />
                </button>
              );
            }
            const err = errors[f.name]?.message;
            const span = f.span === 2 || ['textarea', 'multi'].includes(f.type) ? 'sm:col-span-2' : '';
            const id = `f-${f.name}`;
            if (f.type === 'section') return <div key={f.name} className="sm:col-span-2 pt-2 eyebrow border-t border-line mt-1">{tx(f.label)}</div>;
            if (f.type === 'toggle') {
              return <div key={f.name} className={clsx(span, 'sm:col-span-2')}><Controller control={control} name={f.name} render={({ field }) => <Toggle checked={field.value} onChange={field.onChange} label={f.label} description={f.hint} disabled={f.readOnly} />} /></div>;
            }
            return (
              <Field key={f.name} label={f.label} required={f.required} error={err} hint={f.hint} className={span} htmlFor={id}>
                {f.type === 'textarea' ? (
                  <Textarea id={id} rows={f.rows ?? 3} placeholder={tx(f.placeholder)} invalid={!!err} {...register(f.name)} />
                ) : f.type === 'select' ? (
                  <Select id={id} options={f.options} placeholder={f.placeholder ?? (f.required ? undefined : '— None —')} invalid={!!err} disabled={f.readOnly} {...register(f.name)} />
                ) : f.type === 'date' ? (
                  <Controller control={control} name={f.name} render={({ field }) => <DateInput id={id} name={field.name} invalid={!!err} disabled={f.readOnly} placeholder={f.placeholder} value={field.value ?? ''} onChange={(e) => field.onChange(e.target.value)} onBlur={field.onBlur} ref={field.ref} />} />
                ) : f.type === 'multi' ? (
                  <Controller control={control} name={f.name} render={({ field }) => <MultiPicker options={f.options} value={field.value ?? []} onChange={field.onChange} empty={f.emptyText} />} />
                ) : (
                  <Input
                    id={id}
                    type={{ money: 'number', number: 'number', date: 'date', datetime: 'datetime-local', email: 'email', url: 'url', password: 'password' }[f.type] ?? 'text'}
                    step={f.type === 'money' ? '0.01' : undefined}
                    min={f.min}
                    max={f.max}
                    placeholder={tx(f.placeholder)}
                    autoComplete={f.type === 'password' ? 'new-password' : 'off'}
                    invalid={!!err}
                    readOnly={f.readOnly}
                    {...register(f.name)}
                  />
                )}
              </Field>
            );
          })}
        </div>
        {children}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

/** Checkbox list with search, for assigning people/audiences/campaigns. */
export function MultiPicker({ options = [], value = [], onChange, empty = 'No options available' }) {
  const [q, setQ] = useState('');
  const set = new Set(value.map(Number));
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));
  const toggle = (v) => onChange(set.has(Number(v)) ? value.filter((x) => Number(x) !== Number(v)) : [...value, Number(v)]);
  if (!options.length) return <p className="text-[13px] text-ink-3">{tx(empty)}</p>;
  return (
    <div className="rounded-xl border border-line">
      {options.length > 6 && <input className="w-full h-9 px-3 border-b border-line bg-transparent text-[13px] outline-none" placeholder={$t("Filter…")} value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="max-h-48 overflow-y-auto p-1.5 grid sm:grid-cols-2 gap-0.5">
        {shown.map((o) => (
          <label key={o.value} className={clsx('flex items-center gap-2 px-2 h-9 rounded-lg cursor-pointer text-[13px]', set.has(Number(o.value)) ? 'bg-brand-soft text-brand-ink font-semibold' : 'hover:bg-surface-3 text-ink-2')}>
            <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={set.has(Number(o.value))} onChange={() => toggle(o.value)} />
            <span className="truncate">{tx(o.label)}</span>
            {o.hint && <span className="ms-auto text-[11px] text-ink-3 truncate">{o.hint}</span>}
          </label>
        ))}
      </div>
      <div className="px-3 py-1.5 border-t border-line text-[11.5px] text-ink-3">{value.length}{' '}{$t("selected")}</div>
    </div>
  );
}
