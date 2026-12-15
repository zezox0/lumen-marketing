/**
 * WhatsApp Business Platform (Cloud API) — official Graph endpoints only.
 * Every company connects its own number from the Integrations page, so every call takes that
 * company's credentials: { token, phoneNumberId, wabaId }. Nothing here comes from server/.env.
 * Messages are only ever sent from an explicit, confirmed user action; nothing is sent automatically.
 */
import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { api, ProviderError } from '../http.js';

const G = () => `https://graph.facebook.com/${env.META_GRAPH_VERSION}`;
const auth = (c) => ({ Authorization: `Bearer ${c.token}` });

export const WHATSAPP_ERRORS = {
  token: 'WhatsApp rejected the access token. It may be wrong or expired: create a new one and update it here.',
  ids: 'WhatsApp could not find this number or account with this token. Check the two IDs and the token’s permissions.',
  mismatch: 'This phone number does not belong to this WhatsApp Business Account. Check both IDs.',
  network: 'Could not reach WhatsApp. Please try again in a minute.',
};

/** Meta's error → plain text the company can act on. Other errors (e.g. a template problem) keep Meta's wording. */
export function describeWhatsAppError(err) {
  const code = err?.body?.error?.code;
  if (code === 190 || err?.status === 401) return WHATSAPP_ERRORS.token;
  if (code === 10 || (code >= 200 && code <= 299) || (code === 100 && err.body.error.error_subcode === 33)) return WHATSAPP_ERRORS.ids;
  if (err?.status >= 500) return WHATSAPP_ERRORS.network;
  return err?.message ?? 'Unknown error';
}
export const isTokenError = (err) => describeWhatsAppError(err) === WHATSAPP_ERRORS.token;

export const whatsapp = {
  key: 'WHATSAPP',
  oauth: false,
  // Always available: each company brings its own number and token.
  missingEnv: () => [],

  /** Proves the token works, can read this number, and that the number belongs to the business account. */
  async verify(c) {
    const r = await api(`${G()}/${c.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,code_verification_status`, { headers: auth(c) });
    const numbers = await api(`${G()}/${c.wabaId}/phone_numbers?fields=id&limit=100`, { headers: auth(c) });
    if (!(numbers.data ?? []).some((n) => String(n.id) === c.phoneNumberId)) throw new ProviderError(WHATSAPP_ERRORS.mismatch, 400);
    return { externalUser: r.verified_name ? `${r.verified_name} (${r.display_phone_number})` : r.display_phone_number, phone: r };
  },

  async templates(c) {
    const r = await api(`${G()}/${c.wabaId}/message_templates?fields=name,status,language,category,components&limit=200`, { headers: auth(c) });
    return (r.data ?? []).map((t) => ({ name: t.name, status: t.status, language: t.language, category: t.category, body: t.components?.find((x) => x.type === 'BODY')?.text ?? '' }));
  },

  /** Sends an approved template message. Template messages are required outside the 24h service window. */
  async sendTemplate(c, { to, template, language, params = [] }) {
    const body = {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: template,
        language: { code: language },
        ...(params.length ? { components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: String(text).slice(0, 1000) })) }] } : {}),
      },
    };
    const r = await api(`${G()}/${c.phoneNumberId}/messages`, { method: 'POST', headers: auth(c), body });
    return { waMessageId: r.messages?.[0]?.id ?? null };
  },

  /** X-Hub-Signature-256 verification over the raw request body, with the company's own app secret. */
  validSignature(rawBody, header, appSecret) {
    if (!appSecret || !header?.startsWith('sha256=')) return false;
    const expected = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
    const a = Buffer.from(header.slice(7));
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  },
};
