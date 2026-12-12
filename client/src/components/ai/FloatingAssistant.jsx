import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { Sparkles, X, Maximize2, Plus } from 'lucide-react';
import { ChatView } from './ChatView';
import { useAuth } from '../../context/AuthContext';
import { t as $t } from '../../i18n';


/** Compact assistant panel available on every page; aware of the current page. */
export function FloatingAssistant({ open, setOpen }) {
  const { can } = useAuth();
  const { pathname } = useLocation();
  const [conversationId, setConversationId] = useState(() => Number(sessionStorage.getItem('ai.panel.conv')) || null);

  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); setOpen((o) => !o); } };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [setOpen]);
  useEffect(() => { conversationId ? sessionStorage.setItem('ai.panel.conv', conversationId) : sessionStorage.removeItem('ai.panel.conv'); }, [conversationId]);

  if (!can('use_ai_assistant') || pathname.startsWith('/assistant')) return null;

  return createPortal(
    <>
      {!open && (
        <button onClick={() => setOpen(true)} className="no-print fixed bottom-5 end-5 z-40 group flex items-center gap-2 h-12 ps-3.5 pe-4 rounded-full bg-gradient-to-r from-indigo-600 to-teal-600 text-white shadow-[0_10px_30px_-8px_rgba(79,70,229,0.6)] hover:scale-[1.03] active:scale-[0.98] transition-transform" aria-label={$t("Open AI assistant")}>
          <Sparkles className="size-5" />
          <span className="text-[13.5px] font-semibold hidden sm:inline">{$t("Ask AI")}</span>
        </button>
      )}
      {open && (
        <div className="no-print fixed z-[60] inset-0 sm:inset-auto sm:bottom-5 sm:end-5 sm:w-[420px] sm:h-[min(640px,calc(100vh-40px))] bg-surface sm:rounded-2xl border border-line shadow-modal flex flex-col overflow-hidden animate-pop" role="dialog" aria-label={$t("AI assistant")}>
          <div className="flex items-center gap-2 px-4 h-14 border-b border-line bg-gradient-to-r from-brand-soft/70 to-accent-soft/70">
            <span className="grid place-items-center size-8 rounded-xl bg-gradient-to-br from-indigo-500 to-teal-500 text-white"><Sparkles className="size-4" /></span>
            <div className="flex-1 min-w-0"><div className="font-bold text-[14px] leading-tight">{$t("AI Marketing Assistant")}</div><div className="text-[11px] text-ink-3 truncate">{$t('Context: {path}', { path: pathname })}</div></div>
            <button onClick={() => setConversationId(null)} className="grid place-items-center size-8 rounded-lg hover:bg-surface/60 text-ink-2" title={$t("New conversation")} aria-label={$t("New conversation")}><Plus className="size-4" /></button>
            <Link to={conversationId ? `/assistant?c=${conversationId}` : '/assistant'} onClick={() => setOpen(false)} className="grid place-items-center size-8 rounded-lg hover:bg-surface/60 text-ink-2" title={$t("Open full assistant")} aria-label={$t("Open full assistant")}><Maximize2 className="size-4" /></Link>
            <button onClick={() => setOpen(false)} className="grid place-items-center size-8 rounded-lg hover:bg-surface/60 text-ink-2" aria-label={$t("Close")}><X className="size-4" /></button>
          </div>
          <ChatView compact conversationId={conversationId} onConversationCreated={setConversationId} />
        </div>
      )}
    </>,
    document.body,
  );
}
