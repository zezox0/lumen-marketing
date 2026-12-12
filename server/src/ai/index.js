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

export function getProvider() {
  const s = aiStatus();
  if (!s.configured) return null;
  if (!cached) cached = PROVIDERS[env.AI_PROVIDER].create({ apiKey: env.AI_API_KEY, model: env.AI_MODEL });
  return cached;
}

export function describeAiError(err) {
  return PROVIDERS[env.AI_PROVIDER]?.describe(err) ?? null;
}
