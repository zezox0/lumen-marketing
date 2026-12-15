import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { t } from '../i18n';

dayjs.extend(relativeTime);

let currency = 'USD';
export const setCurrency = (c) => (currency = c || 'USD');

// In Arabic, regional currencies read best as "1,250 ج.م" (Latin digits kept, as everywhere else in the app).
const AR_SYMBOL = { EGP: 'ج.م', SAR: 'ر.س', AED: 'د.إ', KWD: 'د.ك', QAR: 'ر.ق', BHD: 'د.ب', OMR: 'ر.ع', JOD: 'د.أ' };
// Large numbers read as words in Arabic (125 ألف), as people say them.
const compactLocale = () => (dayjs.locale() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US');
export const money = (n, { compact = false } = {}) => {
  if (n == null) return '—';
  const opts = { maximumFractionDigits: compact || Math.abs(n) >= 1000 || Number.isInteger(Number(n)) ? 0 : 2, notation: compact ? 'compact' : 'standard' };
  if (dayjs.locale() === 'ar' && AR_SYMBOL[currency]) return `${new Intl.NumberFormat(compact ? compactLocale() : 'en-US', { ...opts, minimumFractionDigits: opts.maximumFractionDigits ? 2 : 0 }).format(n)} ${AR_SYMBOL[currency]}`;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, ...opts }).format(n);
};
export const number = (n, { compact = false } = {}) => (n == null ? '—' : new Intl.NumberFormat(compact ? compactLocale() : 'en-US', { notation: compact ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n));
export const pct = (n, d = 1) => (n == null ? '—' : `${Number(n).toFixed(d)}%`);
// Arabic reads day → month → year (8 ديسمبر 2026); English keeps Dec 8, 2026.
const ar = () => dayjs.locale() === 'ar';
export const date = (d, f) => (d ? dayjs(d).format(f ?? (ar() ? 'D MMMM YYYY' : 'MMM D, YYYY')) : '—');
export const shortDate = (d) => (d ? dayjs(d).format(ar() ? 'D MMMM' : 'MMM D') : '—');
export const dateTime = (d) => (d ? dayjs(d).format(ar() ? 'D MMMM YYYY · HH:mm' : 'MMM D, YYYY · HH:mm') : '—');
export const ago = (d) => (d ? dayjs(d).fromNow() : '—');
export const toInputDate = (d) => (d ? dayjs(d).format('YYYY-MM-DD') : '');
export const humanize = (v) => (v == null || v === '' ? '—' : t(String(v).toLowerCase().split('_').map((w) => w[0]?.toUpperCase() + w.slice(1)).join(' ')));
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
export const bytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
export const daysUntil = (d) => (d ? dayjs(d).startOf('day').diff(dayjs().startOf('day'), 'day') : null);
export const monthLabel = (m) => dayjs(`${m}-01`).format('MMM YY');

/** Staff number as shown everywhere: 12 → EMP-0012. */
export const employeeNo = (n) => (n ? `EMP-${String(n).padStart(4, '0')}` : '—');
