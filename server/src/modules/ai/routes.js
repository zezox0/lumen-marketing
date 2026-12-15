import { Router } from 'express';
import { tenant } from '../../db/tenant.js';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { requirePermission } from '../../middleware/auth.js';
import { aiLimiter } from '../../middleware/security.js';
import { parseBody, toInt, notFound, HttpError } from '../../utils/http.js';
import { getProvider, aiStatusFor, describeAiErrorFor } from '../../ai/index.js';
import { toolsFor, runTool } from '../../ai/tools.js';
import { systemPrompt } from '../../ai/prompt.js';
import { campaignWhere, clientWhere, audienceWhere, and } from '../../services/scope.js';
import { logActivity } from '../../utils/activity.js';

const r = Router();
r.use(requirePermission('use_ai_assistant'));

r.get('/status', (req, res) => res.json(aiStatusFor(req.user)));

async function ownConversation(user, id) {
  // Conversations are private: only the owner can read or modify them.
  const c = await prisma.aiConversation.findFirst({ where: { id, userId: user.id } });
  if (!c) throw notFound('Conversation');
  return c;
}

r.get('/conversations', async (req, res) => {
  const q = String(req.query.search ?? '').trim().slice(0, 80);
  const where = { userId: req.user.id, ...(q ? { OR: [{ title: { contains: q } }, { messages: { some: { content: { contains: q } } } }] } : {}) };
  const items = await prisma.aiConversation.findMany({
    where, orderBy: { updatedAt: 'desc' }, take: 100,
    select: { id: true, title: true, createdAt: true, updatedAt: true, _count: { select: { messages: true } } },
  });
  res.json({ items });
});

r.post('/conversations', async (req, res) => {
  const { title } = parseBody(z.object({ title: z.string().trim().max(200).optional() }), req.body);
  const c = await prisma.aiConversation.create({ data: { userId: req.user.id, title: title || 'New conversation' } });
  res.status(201).json(c);
});

r.get('/conversations/:id', async (req, res) => {
  const c = await ownConversation(req.user, toInt(req.params.id));
  const messages = await prisma.aiMessage.findMany({ where: { conversationId: c.id }, orderBy: { createdAt: 'asc' } });
  res.json({ ...c, messages });
});

r.patch('/conversations/:id', async (req, res) => {
  const c = await ownConversation(req.user, toInt(req.params.id));
  const { title } = parseBody(z.object({ title: z.string().trim().min(1).max(200) }), req.body);
  res.json(await prisma.aiConversation.update({ where: { id: c.id }, data: { title } }));
});

r.delete('/conversations/:id', async (req, res) => {
  const c = await ownConversation(req.user, toInt(req.params.id));
  await prisma.aiConversation.delete({ where: { id: c.id } });
  res.json({ ok: true });
});

r.delete('/conversations/:id/messages', async (req, res) => {
  const c = await ownConversation(req.user, toInt(req.params.id));
  await prisma.aiMessage.deleteMany({ where: { conversationId: c.id } });
  res.json({ ok: true });
});

/** Resolve page context from ids, never from client-supplied data, and only within scope. */
async function describePage(user, ctx) {
  if (!ctx?.path) return null;
  const path = String(ctx.path).slice(0, 120);
  const id = Number.parseInt(ctx.entityId, 10);
  if (id > 0) {
    if (ctx.entityType === 'campaign') {
      const c = await prisma.campaign.findFirst({ where: and(campaignWhere(user), { id }), select: { id: true, name: true } });
      if (c) return `campaign #${c.id} "${c.name}" (${path}) — use get_campaign_details with campaignId ${c.id} for its data`;
    }
    if (ctx.entityType === 'client' && user.role !== 'CLIENT') {
      const c = await prisma.client.findFirst({ where: and(clientWhere(user), { id }), select: { id: true, name: true } });
      if (c) return `client #${c.id} "${c.name}" (${path}) — use get_client_summary with clientId ${c.id}`;
    }
    if (ctx.entityType === 'audience' && user.role !== 'CLIENT') {
      const a = await prisma.audience.findFirst({ where: and(audienceWhere(user), { id }), select: { id: true, name: true } });
      if (a) return `audience #${a.id} "${a.name}" (${path})`;
    }
  }
  const title = String(ctx.title ?? '').replace(/[^\w\s&/-]/g, '').slice(0, 60);
  return `${title || 'a page'} (${path})`;
}

function sse(res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  return (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
}

async function companyName() {
  const s = await prisma.companySettings.findUnique({ where: { id: tenant.companyId() }, select: { companyName: true } });
  return s?.companyName ?? 'the company';
}

async function companyCurrency() {
  const s = await prisma.companySettings.findUnique({ where: { id: tenant.companyId() }, select: { currency: true } });
  return s?.currency || 'USD';
}

async function respond(req, res, conversation, pageContext) {
  const provider = getProvider();
  const history = await prisma.aiMessage.findMany({ where: { conversationId: conversation.id, isError: false }, orderBy: { createdAt: 'desc' }, take: 30 });
  const messages = history.reverse().map((m) => ({ role: m.role, content: m.content }));
  while (messages.length && messages[0].role !== 'user') messages.shift();

  const send = sse(res);
  const abort = new AbortController();
  res.on('close', () => { if (!res.writableEnded) abort.abort(); });
  const tools = toolsFor(req.user);
  try {
    const result = await provider.chat({
      system: systemPrompt({ user: req.user, company: await companyName(), currency: await companyCurrency(), pageContext: await describePage(req.user, pageContext) }),
      messages,
      tools,
      runTool: (name, input) => runTool(req.user, name, input),
      onText: (t) => send({ type: 'text', text: t }),
      onTool: (name) => send({ type: 'tool', name }),
      signal: abort.signal,
    });
    const saved = await prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'assistant', content: result.text || '_No response was generated._', toolCalls: result.toolLog.length ? result.toolLog : undefined } });
    await prisma.aiConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
    send({ type: 'done', message: saved });
  } catch (err) {
    if (abort.signal.aborted) return res.end();
    console.error('AI error', err);
    const msg = describeAiErrorFor(req.user, err) ?? 'The assistant could not respond. Please try again.';
    const saved = await prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'assistant', content: msg, isError: true } });
    send({ type: 'error', error: msg, message: saved });
  }
  res.end();
}

const messageSchema = z.object({
  content: z.string().trim().min(1, 'Message is empty').max(8000),
  pageContext: z.object({ path: z.string().max(200), title: z.string().max(200).optional(), entityType: z.string().max(32).optional(), entityId: z.union([z.string(), z.number()]).optional() }).optional(),
});

function requireConfigured() {
  if (!getProvider()) throw new HttpError(503, 'The AI assistant is not available right now.');
}

r.post('/conversations/:id/messages', aiLimiter, async (req, res) => {
  requireConfigured();
  const c = await ownConversation(req.user, toInt(req.params.id));
  const { content, pageContext } = parseBody(messageSchema, req.body);
  await prisma.aiMessage.create({ data: { conversationId: c.id, role: 'user', content } });
  const count = await prisma.aiMessage.count({ where: { conversationId: c.id } });
  if (count === 1 && c.title === 'New conversation') {
    await prisma.aiConversation.update({ where: { id: c.id }, data: { title: content.replace(/\s+/g, ' ').slice(0, 60) } });
  }
  if (count === 1) await logActivity(req, { action: 'ai_conversation', entityType: 'ai', entityId: c.id, description: 'Started an AI assistant conversation' });
  await respond(req, res, c, pageContext);
});

/** Retry: drop the last assistant reply and regenerate from the latest user message. */
r.post('/conversations/:id/retry', aiLimiter, async (req, res) => {
  requireConfigured();
  const c = await ownConversation(req.user, toInt(req.params.id));
  const last = await prisma.aiMessage.findFirst({ where: { conversationId: c.id }, orderBy: { createdAt: 'desc' } });
  if (last?.role === 'assistant') await prisma.aiMessage.delete({ where: { id: last.id } });
  await respond(req, res, c, req.body?.pageContext);
});

/** One-shot insights for the dashboard (not stored as a conversation). */
r.post('/insights', aiLimiter, async (req, res) => {
  requireConfigured();
  const provider = getProvider();
  try {
    const result = await provider.chat({
      system: systemPrompt({ user: req.user, company: await companyName(), currency: await companyCurrency() }),
      messages: [{ role: 'user', content: 'Review my current marketing data using the tools and give me 4–6 short, prioritised insights for this week: what needs attention, risks (budget, deadlines, overdue tasks), and opportunities. One or two sentences each, as a bullet list, each starting with a bold label. Only state facts the tools returned.' }],
      tools: toolsFor(req.user),
      runTool: (name, input) => runTool(req.user, name, input),
    });
    res.json({ text: result.text, generatedAt: new Date(), model: result.model });
  } catch (err) {
    console.error('AI insights error', err);
    throw new HttpError(502, describeAiErrorFor(req.user, err) ?? 'Could not generate insights');
  }
});

export default r;
