import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowUp, Copy, Check, RotateCw, Sparkles, Square, Database, AlertTriangle, KeyRound } from 'lucide-react';
import clsx from 'clsx';
import { api, streamPost, errorMessage } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Avatar, Spinner } from '../ui';
import { t as $t, tx } from '../../i18n';


const TOOL_LABEL = {
  get_overview: 'Reading workspace overview', list_campaigns: 'Looking up campaigns', get_campaign_details: 'Opening campaign details',
  get_campaigns_needing_attention: 'Checking campaigns that need attention', get_budget_summary: 'Reviewing budgets', get_expense_breakdown: 'Analysing expenses',
  compare_campaigns: 'Comparing campaigns', get_performance: 'Reading performance metrics', list_clients: 'Looking up clients',
  get_client_summary: 'Opening client profile', list_audiences: 'Looking up audiences', list_tasks: 'Checking tasks',
};

/** Derives safe page context (route + entity id) for the assistant. The server resolves the entity itself. */
export function usePageContext() {
  const { pathname } = useLocation();
  const m = /^\/(?:portal\/)?(campaigns|clients|audiences)\/(\d+)/.exec(pathname);
  return { path: pathname, title: document.title, ...(m ? { entityType: m[1].slice(0, -1), entityId: m[2] } : {}) };
}

export const SUGGESTIONS = [
  'How many campaigns are currently active?',
  'Which campaigns are over budget or close to it?',
  'What should we focus on this week?',
  'Which campaigns are ending in the next 14 days?',
  'Summarize our campaign performance',
  'Write 3 Instagram captions for our newest campaign',
];

function Message({ m, onRetry, isLast, user }) {
  const [copied, setCopied] = useState(false);
  const mine = m.role === 'user';
  const copy = async () => { await navigator.clipboard.writeText(m.content); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return (
    <div className={clsx('flex gap-3 group animate-fade', mine && 'flex-row-reverse')}>
      {mine ? <Avatar user={user} size={30} /> : <span className="grid place-items-center size-[30px] rounded-full bg-gradient-to-br from-indigo-500 to-teal-500 text-white shrink-0 shadow"><Sparkles className="size-4" /></span>}
      <div className={clsx('min-w-0 max-w-[85%]', mine && 'flex flex-col items-end')}>
        <div className={clsx('rounded-2xl px-4 py-2.5', mine ? 'bg-brand text-white rounded-se-md' : m.isError ? 'bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-ss-md' : 'bg-surface border border-line rounded-ss-md shadow-card')}>
          {mine ? <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{m.content}</p> : (
            <div className={clsx('prose-chat', m.isError && 'text-rose-700 dark:text-rose-300')}>
              {m.isError && <AlertTriangle className="size-4 inline me-1.5 -mt-0.5" />}
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ node, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" /> }}>{(m.isError ? tx(m.content) : m.content) || ' '}</ReactMarkdown>
              {m.streaming && <span className="inline-block w-1.5 h-4 bg-brand align-middle animate-pulse ms-0.5 rounded-sm" />}
            </div>
          )}
        </div>
        {!mine && !m.streaming && (
          <div className="flex items-center gap-1 mt-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            {m.toolCalls?.length > 0 && <span className="inline-flex items-center gap-1 text-[11px] text-ink-3 me-1"><Database className="size-3" />{m.toolCalls.length > 1 ? $t('Used {n} data lookups', { n: m.toolCalls.length }) : $t('Used 1 data lookup')}</span>}
            <button onClick={copy} className="inline-flex items-center gap-1 h-6 px-2 rounded-md text-[11.5px] text-ink-3 hover:bg-surface-3 hover:text-ink">{copied ? <Check className="size-3" /> : <Copy className="size-3" />}{copied ? $t("Copied") : $t("Copy")}</button>
            {isLast && onRetry && <button onClick={onRetry} className="inline-flex items-center gap-1 h-6 px-2 rounded-md text-[11.5px] text-ink-3 hover:bg-surface-3 hover:text-ink"><RotateCw className="size-3" />{$t("Retry")}</button>}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Conversation view with streaming. If `conversationId` is null, the first message
 * creates a conversation and reports it via onConversationCreated.
 */
export function ChatView({ conversationId, onConversationCreated, onChanged, compact, seedPrompt, onSeedUsed }) {
  const { user } = useAuth();
  const toast = useToast();
  const ctx = usePageContext();
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [tool, setTool] = useState(null);
  const abortRef = useRef(null);
  const endRef = useRef(null);
  const taRef = useRef(null);
  const skipLoad = useRef(false);

  useEffect(() => { api.get('/ai/status').then((r) => setStatus(r.data)).catch(() => setStatus({ configured: false })); }, []);
  useEffect(() => {
    if (skipLoad.current) { skipLoad.current = false; return; }
    if (!conversationId) { setMessages([]); return; }
    setLoading(true);
    api.get(`/ai/conversations/${conversationId}`).then((r) => setMessages(r.data.messages)).catch((e) => toast.error($t("Could not load conversation"), errorMessage(e))).finally(() => setLoading(false));
  }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, tool]);
  useEffect(() => () => abortRef.current?.abort(), []);
  // A prompt handed over from another page is pre-filled, never auto-sent.
  useEffect(() => { if (seedPrompt) { setInput(seedPrompt); onSeedUsed?.(); setTimeout(() => taRef.current?.focus(), 50); } }, [seedPrompt]); // eslint-disable-line react-hooks/exhaustive-deps

  const runStream = async (id, path, body) => {
    setStreaming(true);
    setTool(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setMessages((ms) => [...ms, { id: `tmp-a-${Date.now()}`, role: 'assistant', content: '', streaming: true }]);
    const patchLast = (fn) => setMessages((ms) => { const c = [...ms]; c[c.length - 1] = fn(c[c.length - 1]); return c; });
    try {
      await streamPost(`/ai/conversations/${id}/${path}`, body, {
        signal: ctrl.signal,
        onEvent: (ev) => {
          if (ev.type === 'text') { setTool(null); patchLast((m) => ({ ...m, content: m.content + ev.text })); }
          else if (ev.type === 'tool') setTool(ev.name);
          else if (ev.type === 'done' || ev.type === 'error') patchLast(() => ev.message);
        },
      });
    } catch (err) {
      if (err.name !== 'AbortError') patchLast((m) => ({ ...m, streaming: false, isError: true, content: err.message }));
      else patchLast((m) => ({ ...m, streaming: false, content: `${m.content}\n\n_Stopped._` }));
    } finally {
      setStreaming(false);
      setTool(null);
      onChanged?.();
    }
  };

  const send = async (text) => {
    const content = (text ?? input).trim();
    if (!content || streaming) return;
    setInput('');
    let id = conversationId;
    if (!id) {
      try {
        const { data } = await api.post('/ai/conversations', {});
        id = data.id;
        skipLoad.current = true;
        onConversationCreated?.(id);
      } catch (e) { toast.error($t("Could not start conversation"), errorMessage(e)); return; }
    }
    setMessages((ms) => [...ms, { id: `tmp-u-${Date.now()}`, role: 'user', content }]);
    await runStream(id, 'messages', { content, pageContext: ctx });
  };

  const retry = async () => {
    if (!conversationId || streaming) return;
    setMessages((ms) => (ms[ms.length - 1]?.role === 'assistant' ? ms.slice(0, -1) : ms));
    await runStream(conversationId, 'retry', { pageContext: ctx });
  };

  if (status && !status.configured) {
    return (
      <div className="flex-1 grid place-items-center p-8 text-center">
        <div className="max-w-md">
          <span className="grid place-items-center size-12 mx-auto rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/10"><KeyRound className="size-5" /></span>
          <h3 className="mt-4 font-bold text-ink">{status.reason ? $t("AI assistant is not configured") : $t('The AI assistant is not available right now.')}</h3>
          {!status.reason && <p className="mt-1 text-[13px] text-ink-2">{$t('Please try again later. Everything else in your workspace works normally.')}</p>}
          {status.reason && <><p className="mt-1 text-[13px] text-ink-2">{$t(status.reason)}</p>
          <p className="mt-3 text-[12.5px] text-ink-3">{$t("An administrator must set")}{' '}<code className="font-mono bg-surface-3 px-1 rounded">AI_PROVIDER</code>, <code className="font-mono bg-surface-3 px-1 rounded">AI_API_KEY</code>{' '}{$t("and optionally")}{' '}<code className="font-mono bg-surface-3 px-1 rounded">AI_MODEL</code>{' '}{$t("in the server's")}{' '}<code className="font-mono">.env</code>{$t(", then restart the API. The rest of the platform works normally without it.")}</p></>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className={clsx('flex-1 overflow-y-auto', compact ? 'px-4 py-4' : 'px-4 sm:px-8 py-6')}>
        <div className="max-w-3xl mx-auto space-y-5">
          {loading ? <div className="grid place-items-center py-20"><Spinner /></div> : !messages.length ? (
            <div className={clsx('text-center', compact ? 'pt-4' : 'pt-12')}>
              <span className="relative inline-grid place-items-center size-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-teal-500 text-white shadow-lg"><Sparkles className="size-6" /></span>
              <h2 className={clsx('mt-4 font-extrabold tracking-tight text-ink', compact ? 'text-lg' : 'text-2xl')}>{$t('How can I help, {name}?', { name: user.fullName.split(' ')[0] })}</h2>
              <p className="mt-1 text-[13px] text-ink-3">{$t("I can answer from your live campaign data (only what you're allowed to see) and help with strategy, copy and plans.")}</p>
              <div className={clsx('mt-6 grid gap-2 text-start', !compact && 'sm:grid-cols-2')}>
                {SUGGESTIONS.slice(0, compact ? 4 : 6).map((s) => (
                  <button key={s} onClick={() => send($t(s))} className="card px-3.5 py-3 text-[13px] text-ink-2 hover:text-ink hover:border-brand/40 hover:shadow-pop transition-all">{$t(s)}</button>
                ))}
              </div>
            </div>
          ) : messages.map((m, i) => <Message key={m.id} m={m} user={user} isLast={i === messages.length - 1} onRetry={!streaming && conversationId ? retry : null} />)}
          {streaming && tool && (
            <div className="flex items-center gap-2 text-[12.5px] text-ink-3 ps-11 animate-fade"><Database className="size-3.5 text-brand" />{$t(TOOL_LABEL[tool] ?? 'Looking up data')}<span className="dot-blink"><span>.</span><span>.</span><span>.</span></span></div>
          )}
          {streaming && !tool && messages[messages.length - 1]?.content === '' && (
            <div className="flex items-center gap-1 ps-11 text-ink-3 dot-blink text-xl leading-none"><span>•</span><span>•</span><span>•</span></div>
          )}
          <div ref={endRef} />
        </div>
      </div>
      <div className={clsx('border-t border-line bg-surface', compact ? 'p-3' : 'p-4')}>
        <div className="max-w-3xl mx-auto">
          <div className="relative flex items-end gap-2 rounded-2xl border border-line bg-surface-2 focus-within:border-brand focus-within:ring-4 focus-within:ring-[var(--ring)] transition p-2">
            <textarea
              ref={taRef}
              value={input}
              onChange={(e) => { setInput(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(180, e.target.scrollHeight)}px`; }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              rows={1}
              placeholder={$t("Ask about your campaigns, budgets, or for marketing ideas…")}
              className="flex-1 resize-none bg-transparent outline-none px-2 py-1.5 text-[14px] max-h-44 placeholder:text-ink-3"
              aria-label={$t("Message the AI assistant")}
            />
            {streaming ? (
              <button onClick={() => abortRef.current?.abort()} className="grid place-items-center size-9 rounded-xl bg-ink text-surface hover:opacity-90" aria-label={$t("Stop generating")}><Square className="size-3.5 fill-current" /></button>
            ) : (
              <button onClick={() => send()} disabled={!input.trim()} className="grid place-items-center size-9 rounded-xl bg-brand text-white disabled:opacity-40 hover:bg-brand-hover transition" aria-label={$t("Send message")}><ArrowUp className="size-4" /></button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-ink-3 text-center">{$t("AI suggestions can be wrong — verify important numbers. The assistant cannot change data.")}</p>
        </div>
      </div>
    </div>
  );
}
