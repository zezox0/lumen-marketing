import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { aiLimiter } from '../../middleware/security.js';
import { forbidden, HttpError } from '../../utils/http.js';
import { isManager } from '../../services/scope.js';
import { mailConfigured } from '../../services/mail/mailer.js';
import { sendWeeklySummary, RESERVED_MAIL } from '../../services/weekly.js';

const r = Router();
r.use(requireAuth);

/** "Email me this week's summary now" for admins and managers. Goes only to the person asking. */
r.post('/send-me', aiLimiter, async (req, res) => {
  if (!isManager(req.user)) throw forbidden('Only administrators and managers receive the weekly summary');
  if (!mailConfigured()) throw new HttpError(503, 'Email is not set up on the server, so the summary cannot be sent.');
  if (RESERVED_MAIL.test(req.user.email)) throw new HttpError(400, 'Your account uses a demo email address that cannot receive mail.');
  const out = await sendWeeklySummary({ onlyUserId: req.user.id });
  if (!out.emailed) throw new HttpError(502, 'The summary could not be emailed. Please try again later.');
  res.json({ ok: true, aiAdvice: Object.values(out.advice).some(Boolean), attention: out.facts.attention.length });
});

export default r;
