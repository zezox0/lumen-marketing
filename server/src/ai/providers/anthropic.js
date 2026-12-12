import Anthropic from '@anthropic-ai/sdk';

export const DEFAULT_MODEL = 'claude-opus-5-5';

// Models that accept adaptive thinking + output_config.effort.
const MODERN = /^claude-(opus|sonnet|haiku|fable|mythos)-(4-[6-9]|5)/;
// Models for which the server-side refusal fallback is recommended.
const FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

/**
 * Streaming chat with a manual tool-use loop (we own the loop so every tool call
 * runs through our permission-scoped executors).
 */
export function createAnthropicProvider({ apiKey, model }) {
  const client = new Anthropic({ apiKey, maxRetries: 2 });
  const m = model || DEFAULT_MODEL;

  async function chat({ system, messages, tools, runTool, onText, onTool, signal, maxTurns = 8 }) {
    const convo = messages.map((x) => ({ role: x.role, content: x.content }));
    const toolDefs = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
    const useFallback = FALLBACK_MODELS.has(m);
    let text = '';
    const toolLog = [];

    for (let turn = 0; turn < maxTurns; turn++) {
      const params = {
        model: m,
        max_tokens: 16000,
        system,
        messages: convo,
        ...(toolDefs.length ? { tools: toolDefs } : {}),
        ...(MODERN.test(m) ? { thinking: { type: 'adaptive' }, output_config: { effort: process.env.AI_EFFORT || 'medium' } } : {}),
      };
      const stream = useFallback
        ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
        : client.messages.stream(params, { signal });

      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          text += event.delta.text;
          onText?.(event.delta.text);
        }
      }
      const msg = await stream.finalMessage();

      if (msg.stop_reason === 'refusal') {
        const note = '\n\n_I can’t help with that request._';
        text += note;
        onText?.(note);
        break;
      }
      const toolUses = msg.content.filter((b) => b.type === 'tool_use');
      if (msg.stop_reason !== 'tool_use' || !toolUses.length) break;

      convo.push({ role: 'assistant', content: msg.content });
      const results = await Promise.all(
        toolUses.map(async (tu) => {
          onTool?.(tu.name, tu.input);
          const out = await runTool(tu.name, tu.input);
          toolLog.push({ name: tu.name, input: tu.input, ok: !out?.error });
          return { type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(out), ...(out?.error ? { is_error: true } : {}) };
        }),
      );
      // All tool results for one assistant turn go back in a single user message.
      convo.push({ role: 'user', content: results });
      if (text && !text.endsWith('\n')) { text += '\n\n'; onText?.('\n\n'); }
    }
    return { text, toolLog, model: m };
  }

  return { name: 'anthropic', model: m, chat };
}

export function describeAnthropicError(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'The AI provider rejected the API key. Check AI_API_KEY.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'The API key does not have access to this model.';
  if (err instanceof Anthropic.NotFoundError) return 'The configured AI model was not found. Check AI_MODEL.';
  if (err instanceof Anthropic.RateLimitError) return 'The AI provider is rate limiting requests. Please try again shortly.';
  if (err instanceof Anthropic.BadRequestError) return `The AI request was rejected: ${err.message}`;
  if (err instanceof Anthropic.APIConnectionError) return 'Could not reach the AI provider. Check the server’s internet connection.';
  if (err instanceof Anthropic.APIError) return 'The AI provider returned an error. Please try again.';
  return null;
}
