/**
 * Google Ads via the official OAuth 2.0 flow and Google Ads REST API.
 * Requires: GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_ADS_DEVELOPER_TOKEN
 * (and optionally GOOGLE_ADS_LOGIN_CUSTOMER_ID for manager accounts).
 */
import { env } from '../../config/env.js';
import { api } from '../http.js';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const ADS = () => `https://googleads.googleapis.com/${env.GOOGLE_ADS_API_VERSION}`;
export const redirectUri = () => `${env.APP_URL}/api/integrations/oauth/google/callback`;

export const googleAds = {
  key: 'GOOGLE_ADS',
  oauth: true,
  missingEnv: () => ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'GOOGLE_ADS_DEVELOPER_TOKEN'].filter((k) => !env[k]),

  authUrl(state) {
    const p = new URLSearchParams({
      client_id: env.GOOGLE_OAUTH_CLIENT_ID,
      redirect_uri: redirectUri(),
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/adwords https://www.googleapis.com/auth/userinfo.email',
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });
    return `${AUTH}?${p}`;
  },

  async exchangeCode(code) {
    const t = await api(TOKEN, { method: 'POST', form: { code, client_id: env.GOOGLE_OAUTH_CLIENT_ID, client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET, redirect_uri: redirectUri(), grant_type: 'authorization_code' } });
    return { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: new Date(Date.now() + (t.expires_in ?? 3600) * 1000) };
  },

  async refresh(refreshToken) {
    const t = await api(TOKEN, { method: 'POST', form: { refresh_token: refreshToken, client_id: env.GOOGLE_OAUTH_CLIENT_ID, client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET, grant_type: 'refresh_token' } });
    return { accessToken: t.access_token, expiresAt: new Date(Date.now() + (t.expires_in ?? 3600) * 1000) };
  },

  headers(accessToken, loginCustomerId) {
    return {
      Authorization: `Bearer ${accessToken}`,
      'developer-token': env.GOOGLE_ADS_DEVELOPER_TOKEN,
      ...(loginCustomerId || env.GOOGLE_ADS_LOGIN_CUSTOMER_ID ? { 'login-customer-id': String(loginCustomerId || env.GOOGLE_ADS_LOGIN_CUSTOMER_ID).replace(/-/g, '') } : {}),
    };
  },

  /** Verification = a real API call that only succeeds with a working token + developer token. */
  async verify(accessToken) {
    const info = await api('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => ({}));
    const r = await api(`${ADS()}/customers:listAccessibleCustomers`, { headers: this.headers(accessToken) });
    return { externalUser: info.email ?? null, customerIds: (r.resourceNames ?? []).map((n) => n.split('/')[1]) };
  },

  async search(accessToken, customerId, query) {
    const r = await api(`${ADS()}/customers/${customerId}/googleAds:searchStream`, { method: 'POST', headers: this.headers(accessToken), body: { query } });
    return (Array.isArray(r) ? r : [r]).flatMap((batch) => batch.results ?? []);
  },

  async listAccounts(accessToken) {
    const { customerIds } = await this.verify(accessToken);
    const out = [];
    for (const id of customerIds.slice(0, 50)) {
      try {
        const [row] = await this.search(accessToken, id, 'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.manager FROM customer LIMIT 1');
        out.push({ externalId: id, name: row?.customer?.descriptiveName || `Customer ${id}`, type: row?.customer?.manager ? 'manager' : 'ad_account', meta: { currency: row?.customer?.currencyCode } });
      } catch (err) {
        out.push({ externalId: id, name: `Customer ${id}`, type: 'ad_account', meta: { error: err.message } });
      }
    }
    return out;
  },

  /** Campaign info + daily metrics for the last 30 days, per selected customer account. */
  async fetchCampaignMetrics(accessToken, customerId) {
    const rows = await this.search(
      accessToken,
      customerId,
      `SELECT campaign.id, campaign.name, campaign.status, campaign.start_date, campaign.end_date, segments.date,
              metrics.impressions, metrics.clicks, metrics.conversions, metrics.cost_micros, metrics.conversions_value
       FROM campaign WHERE segments.date DURING LAST_30_DAYS`,
    );
    return rows.map((r) => ({
      externalId: String(r.campaign.id),
      name: r.campaign.name,
      status: { ENABLED: 'ACTIVE', PAUSED: 'PAUSED', REMOVED: 'CANCELLED' }[r.campaign.status] ?? 'ACTIVE',
      startDate: r.campaign.startDate ?? null,
      endDate: r.campaign.endDate ?? null,
      date: r.segments.date,
      impressions: Number(r.metrics.impressions ?? 0),
      clicks: Number(r.metrics.clicks ?? 0),
      conversions: Math.round(Number(r.metrics.conversions ?? 0)),
      spend: Number(r.metrics.costMicros ?? 0) / 1e6,
      revenue: Number(r.metrics.conversionsValue ?? 0),
    }));
  },

  async revoke(token) {
    await api(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST', form: {} }).catch(() => {});
  },
};
