import crypto from 'node:crypto';
import { z } from 'zod';
import { basePrisma } from '../../db/prisma.js';
import { tenant } from '../../db/tenant.js';
import { HttpError, parseBody, badRequest } from '../../utils/http.js';
import { zOptStr } from '../../utils/query.js';
import { logActivity, notify } from '../../utils/activity.js';
import { securityEvent } from '../../utils/security-log.js';
import { mailConfigured } from '../../services/mail/mailer.js';
import { uniqueJoinCode, normalizeJoinCode } from '../../services/company.js';
import { passwordSchema, hashPassword, finishLogin } from './controller.js';
import { sendExists, createChallenge, createTakenChallenge, challengeReply, verifyChallenge, resendCode, MAIL_DOWN } from './twofactor.js';

/**
 * Public sign-up. Two kinds of account:
 *
 *   owner     creates a new company workspace and becomes its owner. The email is confirmed with a
 *             6-digit code first; until then the company is PENDING and nobody can sign in to it.
 *   employee  asks to join an existing company with its join code. The account stays inactive until
 *             the company's owner (or a manager) approves it in Employees.
 *
 * Neither path reveals whether an email or username is already registered.
 */
const base = {
  fullName: z.string().trim().min(2, 'Enter your full name').max(128),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(191),
  username: z.string().trim().min(3, 'At least 3 characters').max(64).regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, dash and underscore only'),
  jobTitle: zOptStr(128),
  password: passwordSchema,
  language: z.enum(['en', 'ar']).default('en'),
  acceptTerms: z.literal(true, { message: 'You must accept the terms to continue' }),
};
const schema = z.discriminatedUnion('accountType', [
  z.object({ accountType: z.literal('owner'), companyName: z.string().trim().min(2, 'Enter your company name').max(160), ...base }),
  z.object({ accountType: z.literal('employee'), companyCode: z.string().trim().min(4, 'Enter the company code').max(20), ...base }),
], { message: 'Choose whether you own a company or work for one' });


export async function register(req, res) {
  const d = parseBody(schema, req.body);
  return d.accountType === 'owner' ? registerOwner(req, res, d) : requestToJoin(req, res, d);
}

async function registerOwner(req, res, d) {
  // Checked first so the answer doesn't depend on whether the email exists.
  if (!mailConfigured()) throw new HttpError(503, MAIL_DOWN);
  const existing = await basePrisma.user.findFirst({ where: { OR: [{ email: d.email }, { username: d.username }] }, select: { id: true, email: true, fullName: true, language: true } });
  if (existing) {
    securityEvent(req, 'signup_existing_account', { identifier: d.email.replace(/^(.{2}).*(@.*)$/, '$1…$2') });
    // A taken EMAIL gets the same screen as a real sign-up (emails stay private) and its owner
    // gets a "you already have an account" message. A taken username is simply reported:
    // usernames are visible inside the app anyway, and the person needs to pick another.
    if (existing.email === d.email) return res.status(202).json({ verify: true, ...(await createTakenChallenge(req, existing, d.language)) });
    throw badRequest('This username is taken', { fields: { username: 'Already taken' } });
  }
  const role = await basePrisma.role.findUnique({ where: { key: 'ADMIN' } });
  const passwordHash = await hashPassword(d.password);
  const joinCode = await uniqueJoinCode();
  const { user } = await basePrisma.$transaction(async (tx) => {
    const company = await tx.company.create({ data: { name: d.companyName, joinCode, status: 'PENDING', nextEmployeeNo: 2 } });
    await tx.companySettings.create({ data: { id: company.id, companyName: d.companyName, email: d.email, currency: 'EGP', timezone: 'Africa/Cairo' } });
    const user = await tx.user.create({
      data: {
        companyId: company.id, employeeNo: 1, fullName: d.fullName, email: d.email, username: d.username, jobTitle: d.jobTitle ?? 'Owner',
        passwordHash, roleId: role.id, isActive: false, language: d.language,
      },
    });
    await tx.company.update({ where: { id: company.id }, data: { ownerId: user.id } });
    return { user };
  });
  try {
    res.status(202).json({ verify: true, ...(await createChallenge(req, user, 'signup')) });
  } catch (err) {
    // The code could not be sent: undo, so the email and username are free to try again.
    await basePrisma.company.delete({ where: { id: user.companyId } }).catch(() => {});
    throw err;
  }
}

/** Step 2 for owners: the emailed code activates the company and signs the owner in. */
export async function verifySignup(req, res) {
  const user = await verifyChallenge(req, req.body, 'signup');
  await basePrisma.$transaction([
    basePrisma.company.update({ where: { id: user.companyId }, data: { status: 'ACTIVE' } }),
    basePrisma.user.update({ where: { id: user.id }, data: { isActive: true } }),
  ]);
  await tenant.run({ companyId: user.companyId, userId: user.id }, async () => {
    await logActivity(req, { action: 'company_created', entityType: 'company', entityId: user.companyId, description: `${user.fullName} created the company workspace`, userId: user.id });
    await finishLogin(req, res, { ...user, isActive: true });
  });
}

export const resendSignup = (req, res) => resendCode(req, res, 'signup');

const JOIN_OK = (company) => ({ ok: true, company, message: 'Request sent. The company owner will review it, and you can sign in once it is approved.' });

async function requestToJoin(req, res, d) {
  const code = normalizeJoinCode(d.companyCode);
  const company = await basePrisma.company.findUnique({ where: { joinCode: code }, include: { settings: { select: { allowSignup: true } } } });
  if (!company || company.status !== 'ACTIVE') {
    securityEvent(req, 'join_code_rejected', { reason: company ? `company ${company.status}` : 'unknown code' });
    throw badRequest('No company uses this code. Check it with the company owner.', { fields: { companyCode: 'Code not found' } });
  }
  if (company.settings && !company.settings.allowSignup) throw badRequest('This company is not accepting join requests right now. Ask the owner for an email invitation.', { fields: { companyCode: 'Not accepting requests' } });
  const existing = await basePrisma.user.findFirst({ where: { OR: [{ email: d.email }, { username: d.username }] }, select: { id: true, email: true, fullName: true, language: true } });
  if (existing?.email === d.email) {
    // Same answer as a new request; the email's real owner learns they already have an account.
    if (mailConfigured()) await sendExists(existing, d.language);
    return res.status(202).json(JOIN_OK(company.name));
  }
  if (existing) throw badRequest('This username is taken', { fields: { username: 'Already taken' } });

  const role = await basePrisma.role.findUnique({ where: { key: 'EMPLOYEE' } });
  await tenant.run({ companyId: company.id }, async () => {
    const u = await basePrisma.user.create({
      data: {
        companyId: company.id, fullName: d.fullName, email: d.email, username: d.username, jobTitle: d.jobTitle,
        passwordHash: await hashPassword(d.password), roleId: role.id, isActive: false, signupPending: true, language: d.language,
      },
    });
    await logActivity(req, { action: 'signup_requested', entityType: 'user', entityId: u.id, description: `${u.fullName} (${u.email}) asked to join with the company code`, userId: u.id });
    const approvers = await basePrisma.user.findMany({ where: { companyId: company.id, isActive: true, role: { key: { in: ['ADMIN', 'MANAGER'] } } }, select: { id: true } });
    await notify(approvers.map((a) => a.id), { type: 'assignment', title: 'New join request', body: `${u.fullName} (${u.email}) wants to join your company`, link: `/employees/${u.id}` });
  });
  res.status(202).json(JOIN_OK(company.name));
}

/** Lets the sign-up form show which company a code belongs to before submitting. */
export async function lookupCode(req, res) {
  const code = normalizeJoinCode(req.params.code);
  const company = await basePrisma.company.findUnique({ where: { joinCode: code }, select: { name: true, status: true, settings: { select: { allowSignup: true } } } });
  // 404 (not 200) so misses count toward the rate limit and codes can't be guessed in bulk.
  if (!company || company.status !== 'ACTIVE') return res.status(404).json({ found: false });
  res.json({ found: true, name: company.name, accepting: company.settings?.allowSignup !== false });
}
