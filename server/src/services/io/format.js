/** Value formatting shared by CSV and PDF renderers (Excel uses native number formats). */
export const humanEnum = (v) =>
  v == null || v === '' ? '' : String(v).toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

export function formatValue(value, format, currency = 'USD') {
  if (value == null || value === '') return '';
  switch (format) {
    case 'currency':
      return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(value));
    case 'percent':
      return `${Number(value).toFixed(1)}%`;
    case 'number':
      return new Intl.NumberFormat('en-US').format(Number(value));
    case 'date':
      return new Date(value).toISOString().slice(0, 10);
    case 'datetime':
      return new Date(value).toISOString().replace('T', ' ').slice(0, 16);
    case 'enum':
      return humanEnum(value);
    case 'bool':
      return value ? 'Yes' : 'No';
    default:
      return String(value);
  }
}

/** Neutralise spreadsheet formula injection (=, +, -, @ at the start of a cell). */
export const safeCell = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export const fileStamp = () => new Date().toISOString().slice(0, 10);
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'export';
