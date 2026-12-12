import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env, isProd } from '../config/env.js';
import { randomToken, safeEqual } from '../utils/crypto.js';
import { forbidden } from '../utils/http.js';
import { securityEvent } from '../utils/security-log.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** In production the cookies use the __Host- prefix: Secure, Path=/, no Domain — can't be set by a subdomain. */
export const CSRF_COOKIE = isProd ? '__Host-mm_csrf' : 'mm_csrf';
export const csrfCookieOptions = () => ({ httpOnly: false, sameSite: 'strict', secure: isProd, path: '/' });

/** Issue a fresh CSRF token (called on login/logout so a pre-auth token can't be reused). */
export function rotateCsrf(res) {
  const token = randomToken(24);
  res.cookie(CSRF_COOKIE, token, csrfCookieOptions());
  return token;
}

/**
 * Double-submit CSRF protection. A readable cookie holds a random token; every
 * state-changing request must echo it in the X-CSRF-Token header. Cross-site
 * pages can't read our cookie, so they can't forge the header.
 */
export function csrf({ exempt = [] } = {}) {
  return (req, res, next) => {
    let token = req.cookies?.[CSRF_COOKIE];
    if (!token) {
      token = rotateCsrf(res);
      req.cookies[CSRF_COOKIE] = token;
    }
    if (SAFE.has(req.method) || exempt.some((p) => req.path.startsWith(p))) return next();
    const header = req.get('x-csrf-token');
    if (!header || !safeEqual(header, token)) {
      securityEvent(req, 'csrf_rejected', { reason: header ? 'token mismatch' : 'missing header' });
      return next(forbidden('Invalid or missing CSRF token'));
    }
    next();
  };
}

/** Allowed browser origins: the SPA and the API's own public URL. */
const ALLOWED_ORIGINS = new Set([env.CLIENT_URL, env.APP_URL].map((u) => new URL(u).origin));
export const isAllowedOrigin = (origin) => ALLOWED_ORIGINS.has(origin);

/**
 * Second CSRF layer: a state-changing request that carries an Origin (or Referer)
 * header from a foreign site is rejected outright, even before the token check.
 */
export function originCheck(req, _res, next) {
  if (SAFE.has(req.method)) return next();
  const origin = req.get('origin') ?? (req.get('referer') ? safeOrigin(req.get('referer')) : null);
  if (origin && !isAllowedOrigin(origin)) {
    securityEvent(req, 'origin_rejected', { origin: String(origin).slice(0, 120) });
    return next(forbidden('Cross-origin request blocked'));
  }
  next();
}
const safeOrigin = (u) => { try { return new URL(u).origin; } catch { return 'invalid'; } };

/** Production: refuse plain HTTP. GETs are redirected, everything else is rejected. */
export function enforceHttps(req, res, next) {
  if (!isProd || req.secure) return next();
  if (req.method === 'GET' || req.method === 'HEAD') return res.redirect(308, `https://${req.get('host')}${req.originalUrl}`);
  securityEvent(req, 'insecure_request', { reason: 'non-HTTPS write' });
  res.status(403).json({ error: 'HTTPS is required' });
}

/** API responses are private data: never cache them, never render them as a page. */
export function apiHeaders(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  next();
}

const limiter = (name, opts) => rateLimit({
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  ...opts,
  handler: (req, res) => {
    securityEvent(req, 'rate_limited', { limiter: name });
    res.status(429).json({ error: opts.message });
  },
});

export const apiLimiter = limiter('api', { windowMs: 60 * 1000, limit: 600, message: 'Too many requests, please slow down.' });

export const loginLimiter = limiter('login', {
  windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true,
  message: 'Too many login attempts. Try again in 15 minutes.',
});

/** Sign-up and password-reset requests: low volume, abuse-prone (spam, email bombing). */
export const accountLimiter = limiter('account', {
  windowMs: 60 * 60 * 1000, limit: 10,
  message: 'Too many requests. Try again in an hour.',
});

/** Password-reset code checks per IP. Each code also allows only 5 guesses (see auth/otp.js). */
export const otpLimiter = limiter('otp', {
  windowMs: 15 * 60 * 1000, limit: 15, skipSuccessfulRequests: true,
  message: 'Too many verification attempts. Try again in 15 minutes.',
});

export const aiLimiter = limiter('ai', {
  windowMs: 60 * 1000, limit: 20,
  keyGenerator: (req) => (req.user ? `u${req.user.id}` : ipKeyGenerator(req.ip)),
  message: 'AI rate limit reached. Please wait a minute.',
});

/** Uploads, imports and exports are expensive: cap per user. */
export const heavyLimiter = limiter('heavy', {
  windowMs: 10 * 60 * 1000, limit: 60,
  keyGenerator: (req) => (req.user ? `u${req.user.id}` : ipKeyGenerator(req.ip)),
  message: 'Too many uploads or exports. Please wait a few minutes.',
});
