import OpenAI from 'openai';

export const DEFAULT_MODEL = 'gpt-5';
// An alias Google keeps on its current Flash model (fixed names like gemini-2.5-flash get retired for new keys).
export const GEMINI_DEFAULT_MODEL = 'gemini-flash-lite-latest'; // ~3 s replies with tools; the full Flash took 1–2 min
/** Google's OpenAI-compatible endpoint for Gemini (same Chat Completions API, a Gemini API key). */
export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/';

/**
 * Chat Completions with streamed text and function calling. Used for OpenAI and, through
 * Google's OpenAI-compatible endpoint, for Gemini (pass baseURL + its default model).
 */
export function createOpenAIProvider({ apiKey, model, baseURL, defaultModel = DEFAULT_MODEL, name = 'openai', requestExtras = {} }) {
  const client = new OpenAI({ apiKey, maxRetries: 2, ...(baseURL ? { baseURL } : {}) });
  const m = model || defaultModel;

  async function chat({ system, messages, tools, runTool, onText, onTool, signal, maxTurns = 8 }) {
    const convo = [{ role: 'system', content: system }, ...messages.map((x) => ({ role: x.role, content: x.content }))];
    const toolDefs = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
    let text = '';
    const toolLog = [];

    for (let turn = 0; turn < maxTurns; turn++) {
      const stream = await client.chat.completions.create(
        { model: m, messages: convo, stream: true, ...requestExtras, ...(toolDefs.length ? { tools: toolDefs } : {}) },
        { signal },
      );
      const calls = [];
      let finish = null;
      let turnText = '';
      for await (const chunk of stream) {
        const choice = chunk.choices?.[0];
        if (!choice) continue;
        const d = choice.delta ?? {};
        if (d.content) { turnText += d.content; text += d.content; onText?.(d.content); }
        for (const tc of d.tool_calls ?? []) {
          // Gemini may send each call whole and without an index; OpenAI streams pieces by index.
          const c = (calls[tc.index ?? calls.length] ??= { id: '', name: '', args: '' });
          if (tc.id) c.id = tc.id;
          if (tc.function?.name) c.name += tc.function.name;
          if (tc.function?.arguments) c.args += tc.function.arguments;
          // Gemini 3+ thinking models attach a thought signature to each call; it must be sent back with it.
          if (tc.extra_content) c.extra = { ...c.extra, ...tc.extra_content, google: { ...c.extra?.google, ...tc.extra_content.google } };
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      }
      // Run tools whenever the model asked for any (Gemini can end such a turn with "stop", not "tool_calls").
      if (!calls.length || (finish && !['tool_calls', 'stop'].includes(finish))) break;
      calls.forEach((c, i) => { if (!c.id) c.id = `call_${turn}_${i}`; });
      convo.push({ role: 'assistant', content: turnText || null, tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' }, ...(c.extra ? { extra_content: c.extra } : {}) })) });
      for (const c of calls) {
        let input = {};
        try { input = JSON.parse(c.args || '{}'); } catch { /* invalid JSON → empty input */ }
        onTool?.(c.name, input);
        const out = await runTool(c.name, input);
        toolLog.push({ name: c.name, input, ok: !out?.error });
        convo.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out) });
      }
      if (text && !text.endsWith('\n')) { text += '\n\n'; onText?.('\n\n'); }
    }
    return { text, toolLog, model: m };
  }

  return { name, model: m, chat };
}

export function describeOpenAIError(err) {
  if (err instanceof OpenAI.AuthenticationError) return 'The AI provider rejected the API key. Check AI_API_KEY.';
  // Gemini answers a bad key with 400 "API key not valid" or 403, not 401.
  if ((err instanceof OpenAI.BadRequestError || err instanceof OpenAI.PermissionDeniedError) && /api[ _-]?key/i.test(`${err.message} ${JSON.stringify(err.error ?? '')}`)) {
    return 'The AI provider rejected the API key. Check AI_API_KEY.';
  }
  if (err instanceof OpenAI.NotFoundError) return 'The configured AI model was not found. Check AI_MODEL.';
  if (err instanceof OpenAI.RateLimitError && (err.code === 'insufficient_quota' || err.code === 'credit_balance_exhausted' || err.error?.type === 'insufficient_quota')) {
    return 'The AI provider account has no credit left. Add credit in the provider billing settings.';
  }
  // Gemini free tier: a per-day request cap per model ("…per day…", "free_tier") — not a short wait.
  if (err instanceof OpenAI.RateLimitError && /per ?day|free_tier|PerDay/i.test(`${err.message} ${JSON.stringify(err.error ?? '')}`)) {
    return 'The AI provider’s daily free quota is used up. It resets tomorrow; enabling billing on the provider account removes the limit.';
  }
  if (err instanceof OpenAI.RateLimitError) return 'The AI provider is rate limiting requests. Please try again shortly.';
  if (err instanceof OpenAI.InternalServerError && err.status === 503) return 'The AI provider is busy right now (high demand). Please try again in a minute.';
  if (err instanceof OpenAI.APIConnectionError) return 'Could not reach the AI provider.';
  if (err instanceof OpenAI.APIError) return 'The AI provider returned an error. Please try again.';
  return null;
}
