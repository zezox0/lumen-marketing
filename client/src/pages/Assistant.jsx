import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, MessageSquare, Pencil, Trash2, Search, PanelLeft, Eraser, Check, X } from 'lucide-react';
import clsx from 'clsx';
import { useApi, useDebounce } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { ago } from '../lib/format';
import { IconButton, useConfirm, Spinner } from '../components/ui';
import { ChatView } from '../components/ai/ChatView';
import { t as $t } from '../i18n';


export default function Assistant() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [active, setActive] = useState(() => Number(params.get('c')) || null);
  const [q, setQ] = useState('');
  const dq = useDebounce(q);
  const { data, loading, reload } = useApi('/ai/conversations', { search: dq });
  const [renaming, setRenaming] = useState(null);
  const [showList, setShowList] = useState(true);
  const [confirm, dialog] = useConfirm();
  const [seed, setSeed] = useState(params.get('prompt'));
  const [chatKey, setChatKey] = useState(0);

  useEffect(() => { if (window.innerWidth < 1024) setShowList(false); }, []);
  useEffect(() => { const p = new URLSearchParams(); if (active) p.set('c', active); setParams(p, { replace: true }); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const rename = async (id, title) => {
    try { await api.patch(`/ai/conversations/${id}`, { title }); setRenaming(null); reload(); } catch (e) { toast.error($t("Rename failed"), errorMessage(e)); }
  };

  return (
    <div className="flex h-[calc(100vh-64px)]">
      <aside className={clsx('border-e border-line bg-surface flex-col w-[290px] shrink-0', showList ? 'flex absolute lg:static inset-y-16 start-0 z-10 lg:inset-auto shadow-modal lg:shadow-none' : 'hidden')}>
        <div className="p-3 space-y-2 border-b border-line">
          <button onClick={() => { setActive(null); setSeed(null); setChatKey((k) => k + 1); if (window.innerWidth < 1024) setShowList(false); }} className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 text-white font-semibold text-[13.5px] hover:brightness-110 transition"><Plus className="size-4" />{$t("New conversation")}</button>
          <div className="relative"><Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-ink-3" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={$t("Search history…")} className="input h-9 ps-9 text-[13px]" aria-label={$t("Search conversations")} /></div>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {loading && !data ? <div className="grid place-items-center py-8"><Spinner /></div> : !data?.items.length ? <p className="text-center text-[12.5px] text-ink-3 py-8">{q ? $t("No matches") : $t("No conversations yet")}</p> : data.items.map((c) => (
            <div key={c.id} className={clsx('group flex items-center gap-1 rounded-xl px-2 py-1.5 mb-0.5 cursor-pointer', active === c.id ? 'bg-brand-soft' : 'hover:bg-surface-3')} onClick={() => { if (renaming !== c.id) { setActive(c.id); setSeed(null); if (window.innerWidth < 1024) setShowList(false); } }}>
              <MessageSquare className={clsx('size-4 shrink-0', active === c.id ? 'text-brand' : 'text-ink-3')} />
              {renaming === c.id ? (
                <form className="flex-1 flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); rename(c.id, e.target.title.value); }}>
                  <input name="title" defaultValue={c.title} autoFocus className="input h-7 text-[12.5px] px-2" onClick={(e) => e.stopPropagation()} />
                  <IconButton type="submit" size="sm" icon={Check} label={$t("Save")} onClick={(e) => e.stopPropagation()} />
                  <IconButton size="sm" icon={X} label={$t("Cancel")} onClick={(e) => { e.stopPropagation(); setRenaming(null); }} />
                </form>
              ) : (
                <>
                  <div className="flex-1 min-w-0 px-1"><div className="text-[13px] font-medium truncate">{c.title}</div><div className="text-[11px] text-ink-3">{ago(c.updatedAt)} · {c._count.messages}{' '}{$t("msgs")}</div></div>
                  <div className="hidden group-hover:flex">
                    <IconButton size="sm" icon={Pencil} label={$t("Rename")} onClick={(e) => { e.stopPropagation(); setRenaming(c.id); }} />
                    <IconButton size="sm" icon={Trash2} label={$t("Delete conversation")} onClick={(e) => { e.stopPropagation(); confirm({ title: $t("Delete conversation?"), description: `“${c.title}” and all its messages will be deleted permanently.`, confirmLabel: $t("Delete"), onConfirm: async () => { await api.delete(`/ai/conversations/${c.id}`); if (active === c.id) setActive(null); reload(); } }); }} />
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
        <p className="p-3 text-[11px] text-ink-3 border-t border-line">{$t("Conversations are private to you.")}</p>
      </aside>
      <section className="flex-1 flex flex-col min-w-0 bg-bg">
        <div className="h-12 flex items-center gap-2 px-3 border-b border-line bg-surface">
          <IconButton size="sm" icon={PanelLeft} label={$t("Toggle history")} onClick={() => setShowList((s) => !s)} />
          <span className="font-semibold text-[13.5px] truncate">{data?.items.find((c) => c.id === active)?.title ?? $t("New conversation")}</span>
          {active && <button onClick={() => confirm({ title: $t("Clear conversation?"), description: $t("All messages in this conversation will be removed. The conversation itself is kept."), confirmLabel: $t("Clear"), onConfirm: async () => { await api.delete(`/ai/conversations/${active}/messages`); setChatKey((k) => k + 1); reload(); } })} className="ms-auto inline-flex items-center gap-1.5 text-[12.5px] text-ink-3 hover:text-ink"><Eraser className="size-4" />{$t("Clear")}</button>}
        </div>
        <ChatView key={`${chatKey}`} conversationId={active} onConversationCreated={(id) => { setActive(id); reload(); }} onChanged={reload} seedPrompt={seed} onSeedUsed={() => setSeed(null)} />
      </section>
      {dialog}
    </div>
  );
}
