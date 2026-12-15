import { ArrowDown, ArrowUp, ChevronsUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import clsx from 'clsx';
import { SkeletonRows, EmptyState } from '../ui';
import { t as $t } from '../../i18n';
import { tx } from '../../i18n';


/**
 * columns: [{ key, header, render?(row), sortable?, align?, className?, hide?: 'sm'|'md'|'lg' }]
 * sort: { sortBy, sortDir } ; onSort(sortBy, sortDir)
 */
export function DataTable({ columns, rows, loading, sort, onSort, onRowClick, empty, rowKey = 'id', dense }) {
  const hide = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' };
  if (loading && !rows?.length) return <SkeletonRows />;
  if (!rows?.length) return <EmptyState {...(empty ?? { title: $t("Nothing here yet") })} compact />;
  return (
    <div className={clsx('overflow-x-auto transition-opacity', loading && 'opacity-60')}>
      <table className="w-full text-[13.5px]">
        <thead>
          <tr className="border-b border-line">
            {columns.map((c) => {
              const active = sort?.sortBy === c.key;
              return (
                <th key={c.key} scope="col" className={clsx('px-4 h-10 text-start text-[12.5px] font-medium text-ink-3 whitespace-nowrap', c.align === 'right' && 'text-end', hide[c.hide], c.headerClassName)}>
                  {c.sortable && onSort ? (
                    <button className={clsx('inline-flex items-center gap-1 hover:text-ink', active && 'text-ink')} onClick={() => onSort(c.key, active && sort.sortDir === 'desc' ? 'asc' : 'desc')}>
                      {tx(c.header)}
                      {active ? (sort.sortDir === 'desc' ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />) : <ChevronsUpDown className="size-3 opacity-50" />}
                    </button>
                  ) : tx(c.header)}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[rowKey]} onClick={onRowClick ? () => onRowClick(r) : undefined} className={clsx('border-b border-line last:border-0 transition-colors', onRowClick && 'cursor-pointer hover:bg-surface-2')}>
              {columns.map((c) => (
                <td key={c.key} className={clsx('px-4 align-middle', dense ? 'py-2' : 'py-3', c.align === 'right' && 'text-end tabular-nums', hide[c.hide], c.className)}>
                  {c.render ? c.render(r) : r[c.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, totalPages, total, pageSize, onChange }) {
  if (!total) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const pages = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(totalPages, page + 2); p++) pages.push(p);
  const btn = 'grid place-items-center min-w-8 h-8 px-2 rounded-lg text-[13px] font-semibold transition-colors';
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-line text-[12.5px] text-ink-3">
      <span>{$t('Showing {from}–{to} of {total}', { from, to, total })}</span>
      <div className="flex items-center gap-1">
        <button className={clsx(btn, 'hover:bg-surface-3 disabled:opacity-40')} disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label={$t("Previous page")}><ChevronLeft className="size-4" /></button>
        {pages.map((p) => (
          <button key={p} className={clsx(btn, p === page ? 'bg-brand-soft text-brand-ink' : 'hover:bg-surface-3 text-ink-2')} onClick={() => onChange(p)} aria-current={p === page ? 'page' : undefined}>{p}</button>
        ))}
        <button className={clsx(btn, 'hover:bg-surface-3 disabled:opacity-40')} disabled={page >= totalPages} onClick={() => onChange(page + 1)} aria-label={$t("Next page")}><ChevronRight className="size-4" /></button>
      </div>
    </div>
  );
}

/** Horizontal filter row that wraps nicely on mobile. */
export function FilterBar({ children, right }) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center gap-3 px-4 py-3 border-b border-line">
      <div className="grid grid-cols-2 sm:flex sm:flex-1 sm:flex-wrap items-center gap-2 sm:[&>*]:min-w-[128px] [&>:first-child]:col-span-2">{children}</div>
      {right && <div className="flex items-center gap-2">{right}</div>}
    </div>
  );
}
