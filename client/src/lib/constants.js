/** Enum options + semantic tones shared by forms, filters and badges. */
const opts = (values) => values.map((v) => ({ value: v, label: v.toLowerCase().split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') }));

export const CAMPAIGN_TYPES = opts(['SOCIAL_MEDIA', 'PAID_ADVERTISING', 'SEO', 'EMAIL', 'CONTENT', 'INFLUENCER', 'BRANDING', 'EVENTS', 'PRODUCT_LAUNCH', 'OTHER']);
export const CAMPAIGN_STATUSES = opts(['DRAFT', 'PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED']);
export const PLATFORMS = opts(['FACEBOOK', 'INSTAGRAM', 'GOOGLE', 'YOUTUBE', 'TIKTOK', 'LINKEDIN', 'X', 'SNAPCHAT', 'EMAIL', 'WEBSITE', 'WHATSAPP', 'MULTI', 'OFFLINE', 'OTHER']);
export const SEGMENTS = [
  { value: 'POTENTIAL', label: 'Potential customers' }, { value: 'EXISTING', label: 'Existing customers' }, { value: 'RETURNING', label: 'Returning customers' },
  { value: 'HIGH_VALUE', label: 'High-value customers' }, { value: 'WEBSITE_VISITORS', label: 'Website visitors' }, { value: 'SOCIAL_FOLLOWERS', label: 'Social followers' }, { value: 'CUSTOM', label: 'Custom segment' },
];
export const CLIENT_STATUSES = opts(['ACTIVE', 'PROSPECT', 'INACTIVE']);
export const TASK_STATUSES = [{ value: 'TODO', label: 'To Do' }, { value: 'IN_PROGRESS', label: 'In Progress' }, { value: 'IN_REVIEW', label: 'In Review' }, { value: 'COMPLETED', label: 'Completed' }];
export const PRIORITIES = opts(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
export const EXPENSE_CATEGORIES = opts(['ADVERTISING', 'CONTENT_PRODUCTION', 'INFLUENCER', 'SOFTWARE', 'EVENTS', 'PRINTING', 'AGENCY_FEES', 'TRAVEL', 'OTHER']);
export const CONTENT_TYPES = opts(['POST', 'VIDEO', 'STORY', 'REEL', 'AD', 'ARTICLE', 'EMAIL', 'CREATIVE']);
export const CONTENT_STATUSES = [{ value: 'IDEA', label: 'Idea' }, { value: 'DRAFT', label: 'Draft' }, { value: 'IN_REVIEW', label: 'In Review' }, { value: 'APPROVED', label: 'Approved' }, { value: 'PUBLISHED', label: 'Published' }];
export const EVENT_TYPES = opts(['EVENT', 'DEADLINE', 'MEETING', 'LAUNCH', 'OTHER']);
export const ROLES = [{ value: 'ADMIN', label: 'Administrator' }, { value: 'MANAGER', label: 'Manager' }, { value: 'EMPLOYEE', label: 'Employee' }, { value: 'CLIENT', label: 'Client (portal)' }];

/** tone → badge colours */
export const TONE = {
  DRAFT: 'slate', PLANNED: 'sky', ACTIVE: 'emerald', PAUSED: 'amber', COMPLETED: 'brand', CANCELLED: 'rose',
  TODO: 'slate', IN_PROGRESS: 'sky', IN_REVIEW: 'amber',
  LOW: 'slate', MEDIUM: 'sky', HIGH: 'amber', URGENT: 'rose',
  IDEA: 'slate', APPROVED: 'emerald', PUBLISHED: 'brand',
  PROSPECT: 'sky', INACTIVE: 'slate',
  ok: 'emerald', warning: 'amber', over: 'rose',
  CONNECTED: 'emerald', DISCONNECTED: 'slate', NOT_CONFIGURED: 'amber', ERROR: 'rose',
  MANUAL: 'amber', IMPORTED: 'amber', GOOGLE_ADS: 'emerald', META_ADS: 'emerald', META_ORGANIC: 'emerald',
};

/** Chart palette (works in both themes). */
export const CHART = ['#008a7c', '#c9861a', '#4a72c4', '#b8503a', '#8f5fb0', '#6f8f1c'];
export const STATUS_COLOR = { DRAFT: '#a3aea9', PLANNED: '#4a72c4', ACTIVE: '#3c8a5c', PAUSED: '#c9861a', COMPLETED: '#1f6663', CANCELLED: '#b8503a' };
export const SOURCE_LABEL = { MANUAL: 'Manual entry', IMPORTED: 'Imported file', GOOGLE_ADS: 'Google Ads (verified)', META_ADS: 'Meta Ads (verified)', META_ORGANIC: 'Meta organic (verified)' };
