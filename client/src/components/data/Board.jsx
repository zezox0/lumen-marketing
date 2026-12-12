import { useState } from 'react';
import clsx from 'clsx';
import { t as $t } from '../../i18n';
import { tx } from '../../i18n';


/**
 * Generic kanban board with native drag & drop (and keyboard-free fallback via
 * the card's own menu). columns: [{value,label,tone}], getColumn(item), onMove(item, col)
 */
export function Board({ columns, items, getColumn, renderCard, onMove, canMove = () => true }) {
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null);
  return (
    <div className="flex gap-4 overflow-x-auto pb-2 snap-x">
      {columns.map((col) => {
        const list = items.filter((i) => getColumn(i) === col.value);
        return (
          <div
            key={col.value}
            className={clsx('snap-start shrink-0 w-[300px] xl:flex-1 xl:min-w-[260px] rounded-2xl bg-surface-2 border border-line flex flex-col max-h-[calc(100vh-260px)] transition-colors', over === col.value && 'border-brand bg-brand-soft/40')}
            onDragOver={(e) => { e.preventDefault(); setOver(col.value); }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const item = items.find((i) => String(i.id) === e.dataTransfer.getData('text/plain'));
              if (item && getColumn(item) !== col.value) onMove(item, col.value);
              setDragId(null);
            }}
          >
            <div className="flex items-center justify-between px-3.5 h-11 border-b border-line">
              <span className="flex items-center gap-2 font-bold text-[13px]"><span className={clsx('size-2 rounded-full', col.dot)} />{tx(col.label)}</span>
              <span className="text-[11.5px] font-bold text-ink-3 bg-surface px-2 rounded-full">{list.length}</span>
            </div>
            <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1 min-h-[120px]">
              {list.map((item) => (
                <div
                  key={item.id}
                  draggable={canMove(item)}
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(item.id)); setDragId(item.id); }}
                  onDragEnd={() => setDragId(null)}
                  className={clsx('transition-opacity', dragId === item.id && 'opacity-40', canMove(item) && 'cursor-grab active:cursor-grabbing')}
                >
                  {renderCard(item)}
                </div>
              ))}
              {!list.length && <div className="text-center text-[12px] text-ink-3 py-6 border border-dashed border-line rounded-xl">{$t("Drop items here")}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
