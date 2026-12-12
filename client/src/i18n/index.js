/**
 * Tiny i18n layer. Source strings are the English text itself, so untranslated
 * strings fall back gracefully. `t()` works anywhere (components, helpers,
 * toasts); the app re-mounts on language change so every render picks it up.
 *
 *   t('Campaigns')                       → 'الحملات'
 *   t('Good morning, {name}', { name })  → interpolation
 */
import dayjs from 'dayjs';
import ar from './ar';

// Arabic date locale defined inline (importing dayjs/locale/ar trips a Vite pre-bundling bug).
// Latin digits are kept on purpose so numbers stay consistent with money/number formatting.
dayjs.locale(
  {
    name: 'ar',
    weekdays: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
    weekdaysShort: ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'],
    weekdaysMin: ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'],
    months: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
    monthsShort: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
    weekStart: 6,
    relativeTime: { future: 'بعد %s', past: 'منذ %s', s: 'ثوانٍ', m: 'دقيقة', mm: '%d دقائق', h: 'ساعة', hh: '%d ساعات', d: 'يوم', dd: '%d أيام', M: 'شهر', MM: '%d أشهر', y: 'سنة', yy: '%d سنوات' },
    ordinal: (n) => n,
    formats: { LT: 'HH:mm', LTS: 'HH:mm:ss', L: 'D/M/YYYY', LL: 'D MMMM YYYY', LLL: 'D MMMM YYYY HH:mm', LLLL: 'dddd D MMMM YYYY HH:mm' },
  },
  null,
  true,
);

export const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN', dir: 'ltr' },
  { code: 'ar', label: 'العربية', short: 'ع', dir: 'rtl' },
];
const DICTS = { ar };

const stored = () => {
  try { return localStorage.getItem('lang'); } catch { return null; }
};
const browser = () => (navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en');

let current = ['en', 'ar'].includes(stored()) ? stored() : browser();

export const getLang = () => current;
export const isRtl = () => current === 'ar';

export function applyLang(lang) {
  current = lang === 'ar' ? 'ar' : 'en';
  try { localStorage.setItem('lang', current); } catch { /* private mode */ }
  const el = document.documentElement;
  el.lang = current;
  el.dir = current === 'ar' ? 'rtl' : 'ltr';
  dayjs.locale(current);
}
applyLang(current);

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`)) : s);

export function t(s, vars) {
  if (typeof s !== 'string' || !s) return s;
  const dict = DICTS[current];
  if (!dict) return fill(s, vars);
  const hit = dict[s] ?? dict[s.trim()];
  return fill(hit ?? s, vars);
}

/** Translate only if the value is a plain string (safe for props that may be nodes). */
export const tx = (v) => (typeof v === 'string' ? t(v) : v);
