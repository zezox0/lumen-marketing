import OpenAI from 'openai';

export const DEFAULT_MODEL = 'gpt-5';

/** OpenAI Chat Completions with streamed text and function calling. */
export function createOpenAIProvider({ apiKey, model }) {
  const client = new OpenAI({ apiKey, maxRetries: 2 });
  const m = model || DEFAULT_MODEL;

  async function chat({ system, messages, tools, runTool, onText, onTool, signal, maxTurns = 8 }) {
    const convo = [{ role: 'system', content: system }, ...messages.map((x) => ({ role: x.role, content: x.content }))];
    const toolDefs = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
    let text = '';
    const toolLog = [];

    for (let turn = 0; turn < maxTurns; turn++) {
      const stream = await client.chat.completions.create(
        { model: m, messages: convo, stream: true, ...(toolDefs.length ? { tools: toolDefs } : {}) },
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
          const c = (calls[tc.index] ??= { id: '', name: '', args: '' });
          if (tc.id) c.id = tc.id;
          if (tc.function?.name) c.name += tc.function.name;
          if (tc.function?.arguments) c.args += tc.function.arguments;
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      }
      if (finish !== 'tool_calls' || !calls.length) break;
      convo.push({ role: 'assistant', content: turnText || null, tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })) });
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

  return { name: 'openai', model: m, chat };
}

export function describeOpenAIError(err) {
  if (err instanceof OpenAI.AuthenticationError) return 'The AI provider rejected the API key. Check AI_API_KEY.';
  if (err instanceof OpenAI.NotFoundError) return 'The configured AI model was not found. Check AI_MODEL.';
  if (err instanceof OpenAI.RateLimitError && (err.code === 'insufficient_quota' || err.code === 'credit_balance_exhausted' || err.error?.type === 'insufficient_quota')) {
    return 'The AI provider account has no credit left. Add credit in the provider billing settings.';
  }
  if (err instanceof OpenAI.RateLimitError) return 'The AI provider is rate limiting requests. Please try again shortly.';
  if (err instanceof OpenAI.APIConnectionError) return 'Could not reach the AI provider.';
  if (err instanceof OpenAI.APIError) return 'The AI provider returned an error. Please try again.';
  return null;
}
