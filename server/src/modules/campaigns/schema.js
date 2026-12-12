import { z } from 'zod';
import { zOptStr, zOptInt, zOptDate, zMoney, zIds } from '../../utils/query.js';

export const CAMPAIGN_TYPES = ['SOCIAL_MEDIA', 'PAID_ADVERTISING', 'SEO', 'EMAIL', 'CONTENT', 'INFLUENCER', 'BRANDING', 'EVENTS', 'PRODUCT_LAUNCH', 'OTHER'];
export const CAMPAIGN_STATUSES = ['DRAFT', 'PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'];
export const PLATFORMS = ['FACEBOOK', 'INSTAGRAM', 'GOOGLE', 'YOUTUBE', 'TIKTOK', 'LINKEDIN', 'X', 'SNAPCHAT', 'EMAIL', 'WEBSITE', 'WHATSAPP', 'MULTI', 'OFFLINE', 'OTHER'];

const base = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(160),
  description: zOptStr(10000),
  type: z.enum(CAMPAIGN_TYPES).default('OTHER'),
  status: z.enum(CAMPAIGN_STATUSES).default('DRAFT'),
  platform: z.enum(PLATFORMS).default('OTHER'),
  objective: zOptStr(255),
  targetAudienceNote: zOptStr(255),
  clientId: zOptInt(),
  teamId: zOptInt(),
  startDate: zOptDate(),
  endDate: zOptDate(),
  budget: zMoney(),
  expectedResults: zOptStr(5000),
  progress: z.coerce.number().int().min(0).max(100).default(0),
  notes: zOptStr(10000),
  clientVisible: z.boolean().default(false),
  budgetVisibleToClient: z.boolean().default(false),
  assigneeIds: zIds(),
  audienceIds: zIds(),
});

const dateOrder = (d) => !d.startDate || !d.endDate || d.endDate >= d.startDate;
const dateMsg = { message: 'End date must be on or after the start date', path: ['endDate'] };

export const createSchema = base.refine(dateOrder, dateMsg);
export const updateSchema = base.partial().refine(dateOrder, dateMsg);

export const metricSchema = z.object({
  date: z.coerce.date(),
  impressions: z.coerce.number().int().min(0).default(0),
  reach: z.coerce.number().int().min(0).default(0),
  clicks: z.coerce.number().int().min(0).default(0),
  conversions: z.coerce.number().int().min(0).default(0),
  leads: z.coerce.number().int().min(0).default(0),
  engagement: z.coerce.number().int().min(0).default(0),
  spend: zMoney(),
  revenue: zMoney(),
  notes: zOptStr(255),
});
