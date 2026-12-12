/**
 * WhatsApp Business Platform (Cloud API) — official Graph endpoints only.
 * Configure a system-user access token, the business phone number ID and the
 * WhatsApp Business Account ID. Messages are only ever sent from an explicit,
 * confirmed user action; nothing is sent automatically.
 */
import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { api } from '../http.js';

const G = () => `https://graph.facebook.com/${env.META_GRAPH_VERSION}`;
const auth = () => ({ Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` });

export const whatsapp = {
  key: 'WHATSAPP',
  oauth: false,
  missingEnv: () => ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_BUSINESS_ACCOUNT_ID'].filter((k) => !env[k]),

  async verify() {
    const r = await api(`${G()}/${env.WHATSAPP_PHONE_NUMBER_ID}?fields=display_phone_number,verified_name,quality_rating,code_verification_status`, { headers: auth() });
    return { externalUser: r.verified_name ? `${r.verified_name} (${r.display_phone_number})` : r.display_phone_number, phone: r };
  },

  async templates() {
    const r = await api(`${G()}/${env.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates?fields=name,status,language,category,components&limit=200`, { headers: auth() });
    return (r.data ?? []).map((t) => ({ name: t.name, status: t.status, language: t.language, category: t.category, body: t.components?.find((c) => c.type === 'BODY')?.text ?? '' }));
  },

  /** Sends an approved template message. Template messages are required outside the 24h service window. */
  async sendTemplate({ to, template, language, params = [] }) {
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
    const r = await api(`${G()}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, { method: 'POST', headers: auth(), body });
    return { waMessageId: r.messages?.[0]?.id ?? null };
  },

  /** X-Hub-Signature-256 verification over the raw request body. */
  validSignature(rawBody, header) {
    if (!env.WHATSAPP_APP_SECRET || !header?.startsWith('sha256=')) return false;
    const expected = crypto.createHmac('sha256', env.WHATSAPP_APP_SECRET).update(rawBody).digest('hex');
    const a = Buffer.from(header.slice(7));
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  },
};
