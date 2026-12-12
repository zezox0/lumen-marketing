/**
 * Meta (Facebook Pages, Instagram Business, Meta Ads) via Facebook Login and the
 * official Graph / Marketing APIs. Requires META_APP_ID and META_APP_SECRET.
 * The FACEBOOK integration holds the user token; INSTAGRAM is marked connected
 * only when a linked Instagram Business account is actually returned by the API.
 */
import { env } from '../../config/env.js';
import { api } from '../http.js';

const G = () => `https://graph.facebook.com/${env.META_GRAPH_VERSION}`;
export const redirectUri = () => `${env.APP_URL}/api/integrations/oauth/meta/callback`;
const SCOPES = ['ads_read', 'business_management', 'pages_show_list', 'pages_read_engagement', 'read_insights', 'instagram_basic', 'instagram_manage_insights'];

const CONVERSION_ACTIONS = ['purchase', 'offsite_conversion.fb_pixel_purchase', 'lead', 'offsite_conversion.fb_pixel_lead', 'complete_registration', 'onsite_conversion.lead_grouped'];

export const meta = {
  key: 'FACEBOOK',
  oauth: true,
  missingEnv: () => ['META_APP_ID', 'META_APP_SECRET'].filter((k) => !env[k]),

  authUrl(state) {
    // Business apps use Facebook Login for Business: a Configuration ID (set up in the app) instead of a scope list.
    const access = env.META_LOGIN_CONFIG_ID ? { config_id: env.META_LOGIN_CONFIG_ID } : { scope: SCOPES.join(',') };
    const p = new URLSearchParams({ client_id: env.META_APP_ID, redirect_uri: redirectUri(), state, response_type: 'code', ...access });
    return `https://www.facebook.com/${env.META_GRAPH_VERSION}/dialog/oauth?${p}`;
  },

  async exchangeCode(code) {
    const short = await api(`${G()}/oauth/access_token?${new URLSearchParams({ client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, redirect_uri: redirectUri(), code })}`);
    const long = await api(`${G()}/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, fb_exchange_token: short.access_token })}`);
    return { accessToken: long.access_token, refreshToken: null, expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null };
  },

  async verify(accessToken) {
    const me = await api(`${G()}/me?fields=id,name&access_token=${encodeURIComponent(accessToken)}`);
    return { externalUser: me.name ?? me.id };
  },

  async listAccounts(accessToken) {
    const tok = encodeURIComponent(accessToken);
    const [ads, pages] = await Promise.all([
      api(`${G()}/me/adaccounts?fields=id,name,account_status,currency&limit=100&access_token=${tok}`).catch((e) => ({ data: [], error: e.message })),
      api(`${G()}/me/accounts?fields=id,name,category,followers_count,fan_count,instagram_business_account{id,username,followers_count,media_count}&limit=100&access_token=${tok}`).catch((e) => ({ data: [], error: e.message })),
    ]);
    const out = [];
    for (const a of ads.data ?? []) out.push({ externalId: a.id, name: a.name || a.id, type: 'ad_account', meta: { currency: a.currency, status: a.account_status } });
    for (const p of pages.data ?? []) {
      out.push({ externalId: p.id, name: p.name, type: 'page', meta: { category: p.category, followers: p.followers_count ?? p.fan_count ?? null } });
      const ig = p.instagram_business_account;
      if (ig) out.push({ externalId: ig.id, name: `@${ig.username}`, type: 'instagram', meta: { pageId: p.id, followers: ig.followers_count ?? null, media: ig.media_count ?? null } });
    }
    return out;
  },

  /** Daily campaign-level insights for the last 30 days from the Marketing API. */
  async fetchAdInsights(accessToken, adAccountId) {
    const tok = encodeURIComponent(accessToken);
    const fields = 'campaign_id,campaign_name,impressions,reach,clicks,spend,actions,action_values,inline_post_engagement,date_start';
    let url = `${G()}/${adAccountId}/insights?level=campaign&time_increment=1&date_preset=last_30d&fields=${fields}&limit=500&access_token=${tok}`;
    const rows = [];
    for (let page = 0; url && page < 20; page++) {
      const r = await api(url);
      rows.push(...(r.data ?? []));
      url = r.paging?.next ?? null;
    }
    const statuses = await api(`${G()}/${adAccountId}/campaigns?fields=id,name,status,objective,start_time,stop_time&limit=500&access_token=${tok}`).catch(() => ({ data: [] }));
    const st = new Map((statuses.data ?? []).map((c) => [c.id, c]));
    const count = (arr, keys) => (arr ?? []).filter((a) => keys.includes(a.action_type)).reduce((s, a) => s + Number(a.value ?? 0), 0);
    return rows.map((r) => {
      const c = st.get(r.campaign_id);
      return {
        externalId: r.campaign_id, name: r.campaign_name,
        status: { ACTIVE: 'ACTIVE', PAUSED: 'PAUSED', DELETED: 'CANCELLED', ARCHIVED: 'COMPLETED' }[c?.status] ?? 'ACTIVE',
        objective: c?.objective ?? null, startDate: c?.start_time ?? null, endDate: c?.stop_time ?? null,
        date: r.date_start,
        impressions: Number(r.impressions ?? 0), reach: Number(r.reach ?? 0), clicks: Number(r.clicks ?? 0),
        engagement: Number(r.inline_post_engagement ?? 0),
        conversions: Math.round(count(r.actions, CONVERSION_ACTIONS)),
        spend: Number(r.spend ?? 0),
        revenue: count(r.action_values, ['purchase', 'offsite_conversion.fb_pixel_purchase']),
      };
    });
  },

  /** Organic snapshot (followers / media counts) for pages and Instagram accounts. */
  async fetchOrganic(accessToken, account) {
    const tok = encodeURIComponent(accessToken);
    if (account.type === 'instagram') {
      const r = await api(`${G()}/${account.externalId}?fields=username,followers_count,media_count&access_token=${tok}`);
      return { followers: r.followers_count ?? null, media: r.media_count ?? null };
    }
    const r = await api(`${G()}/${account.externalId}?fields=name,followers_count,fan_count&access_token=${tok}`);
    return { followers: r.followers_count ?? r.fan_count ?? null };
  },

  async revoke(accessToken) {
    await api(`${G()}/me/permissions?access_token=${encodeURIComponent(accessToken)}`, { method: 'DELETE' }).catch(() => {});
  },
};
