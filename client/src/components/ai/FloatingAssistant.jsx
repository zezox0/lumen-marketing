import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { X, Maximize2, Plus } from 'lucide-react';
import { ChatView } from './ChatView';
import { useAuth } from '../../context/AuthContext';
import { t as $t } from '../../i18n';


/** Assistant panel, opened from the top bar or with Ctrl+J; knows which page is open. */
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
      {open && (
        <div className="no-print fixed z-[60] inset-0 sm:inset-auto sm:bottom-4 sm:end-4 sm:w-[420px] sm:h-[min(640px,calc(100vh-40px))] bg-surface sm:rounded-2xl border border-line shadow-modal flex flex-col overflow-hidden animate-pop" role="dialog" aria-label={$t("AI assistant")}>
          <div className="flex items-center gap-2 px-4 h-14 border-b border-line">
            <div className="flex-1 min-w-0"><div className="font-bold text-[14px] leading-tight">{$t('Assistant')}</div></div>
            <button onClick={() => setConversationId(null)} className="grid place-items-center size-8 rounded-lg hover:bg-surface-3 text-ink-2" title={$t("New conversation")} aria-label={$t("New conversation")}><Plus className="size-4" /></button>
            <Link to={conversationId ? `/assistant?c=${conversationId}` : '/assistant'} onClick={() => setOpen(false)} className="grid place-items-center size-8 rounded-lg hover:bg-surface-3 text-ink-2" title={$t("Open full assistant")} aria-label={$t("Open full assistant")}><Maximize2 className="size-4" /></Link>
            <button onClick={() => setOpen(false)} className="grid place-items-center size-8 rounded-lg hover:bg-surface-3 text-ink-2" aria-label={$t("Close")}><X className="size-4" /></button>
          </div>
          <ChatView compact conversationId={conversationId} onConversationCreated={setConversationId} />
        </div>
      )}
    </>,
    document.body,
  );
}
