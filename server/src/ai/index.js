import { env } from '../config/env.js';
import { createAnthropicProvider, describeAnthropicError, DEFAULT_MODEL as ANTHROPIC_DEFAULT } from './providers/anthropic.js';
import { createOpenAIProvider, describeOpenAIError, DEFAULT_MODEL as OPENAI_DEFAULT, GEMINI_DEFAULT_MODEL, GEMINI_BASE_URL } from './providers/openai.js';

const PROVIDERS = {
  anthropic: { create: createAnthropicProvider, describe: describeAnthropicError, defaultModel: ANTHROPIC_DEFAULT, label: 'Anthropic Claude' },
  openai: { create: createOpenAIProvider, describe: describeOpenAIError, defaultModel: OPENAI_DEFAULT, label: 'OpenAI' },
  // Gemini through Google's OpenAI-compatible endpoint: same code path, Google's URL and models.
  gemini: { create: (o) => createOpenAIProvider({ ...o, baseURL: GEMINI_BASE_URL, defaultModel: GEMINI_DEFAULT_MODEL, name: 'gemini', requestExtras: { reasoning_effort: process.env.AI_EFFORT === 'high' ? 'high' : 'low' } }), describe: describeOpenAIError, defaultModel: GEMINI_DEFAULT_MODEL, label: 'Google Gemini' },
};

let cached = null;

/** Public, secret-free status for the UI. */
export function aiStatus() {
  const p = PROVIDERS[env.AI_PROVIDER];
  if (!p) return { configured: false, provider: null, reason: 'AI_PROVIDER must be "anthropic", "openai" or "gemini".' };
  if (!env.AI_API_KEY) return { configured: false, provider: env.AI_PROVIDER, providerLabel: p.label, model: env.AI_MODEL || p.defaultModel, reason: 'AI_API_KEY is not set on the server.' };
  return { configured: true, provider: env.AI_PROVIDER, providerLabel: p.label, model: env.AI_MODEL || p.defaultModel };
}

/**
 * The same status for a given person. Provider, model and which setting is missing are for the
 * platform operator only; a company just needs to know whether the assistant works.
 */
export function aiStatusFor(user) {
  const s = aiStatus();
  return user?.isPlatformAdmin ? s : { configured: s.configured };
}

export function getProvider() {
  const s = aiStatus();
  if (!s.configured) return null;
  if (!cached) cached = PROVIDERS[env.AI_PROVIDER].create({ apiKey: env.AI_API_KEY, model: env.AI_MODEL });
  return cached;
}

/**
 * The error text for a given person. Keys, models and billing are the platform operator's to fix,
 * so a company sees a plain "try later" message for those and the real text stays in the server log.
 */
export function describeAiErrorFor(user, err) {
  const msg = describeAiError(err);
  if (!msg || user?.isPlatformAdmin) return msg;
  if (/daily free quota/.test(msg)) return 'The AI assistant has reached its limit for today. Please try again tomorrow.';
  if (/busy right now|rate limiting/.test(msg)) return 'The AI assistant is busy right now. Please try again in a minute.';
  return 'The AI assistant is not available right now.';
}

export function describeAiError(err) {
  return PROVIDERS[env.AI_PROVIDER]?.describe(err) ?? null;
}
