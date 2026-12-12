# Security hardening report — Lumen Marketing Platform

**Date:** 2026-12-02
**Scope:** `server/` (Express + Prisma + MySQL) and `client/` (React + Vite)
**Result:** 40 of 40 automated tests pass: 26 new security tests and 14 existing API tests. The production-mode checks and a browser smoke test also pass.

**Read this first:** one item still needs you. The app's MySQL account has full server-admin rights. Run [`server/security/lockdown-db.sql`](server/security/lockdown-db.sql) as root to fix it (see §3).

---

## 1. What was already in good shape

The codebase already had a solid base:
- bcrypt password hashing;
- HttpOnly session cookies stored as SHA-256 hashes;
- double-submit CSRF;
- Helmet;
- CORS limited to the app's own origin;
- zod validation on every write;
- Prisma for every query;
- an upload allow-list with magic-byte checks;
- AES-256-GCM encryption for OAuth tokens;
- AI and integration keys used only on the server.

The work below closes the gaps that were found.

## 2. Vulnerabilities found and fixed

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | **High** | **Stored XSS.** A client's *Website* field accepted `javascript:alert(document.cookie)`, and the client page rendered it as a clickable link. The company-settings website field had the same problem. | The server only accepts `http(s)` links (`zOptHttpUrl`). The client also passes every link through `safeUrl()`, which blocks any other scheme. |
| 2 | **High** | **Over-privileged DB account.** `mkt_app` held *every* global privilege: SUPER, FILE (read/write server files), SHUTDOWN, CREATE USER, and more. | Script written: [`server/security/lockdown-db.sql`](server/security/lockdown-db.sql). **Needs to be run by you** (§3). |
| 3 | Medium | **No per-account lockout.** Login was only rate-limited per IP, so a botnet could guess one account's password slowly. | After 5 failed logins in 15 minutes the account locks for 15 minutes (HTTP 423). Lockouts are logged. |
| 4 | Medium | **Session fixation.** Logging in kept any session the browser already had. | On login the old session is deleted and both the session token and the CSRF token are replaced. |
| 5 | Medium | **No idle timeout.** A session stayed valid for 72 hours even if nobody used it. | Sessions unused for 12 hours (`SESSION_IDLE_HOURS`) are rejected and deleted. |
| 6 | Medium | **Reset-link weaknesses.** Links lasted 60 minutes, older links still worked after a new one was requested, and in production the link was printed to the server log. | Replaced on 2026-12-05 by an emailed 6-digit code: 5-minute expiry, stored only as a hash, 5 guesses, single use, and real SMTP delivery. See [PASSWORD-RESET.md](PASSWORD-RESET.md). |
| 7 | Medium | **Vulnerable dependencies.** 6 advisories (4 high), from `effect`, `deepmerge-ts` (through the Prisma CLI) and `uuid` (through exceljs). | Patched versions are forced with npm `overrides`. `npm audit` now reports **0 vulnerabilities**. Excel export was retested and works. |
| 8 | Low | **No HTTPS enforcement.** | In production, plain-HTTP GETs get a 308 redirect to HTTPS and plain-HTTP writes are refused. HSTS is set to 1 year including subdomains. Cookies use the `__Host-` prefix with `Secure`. |
| 9 | Low | **Upload gaps.** WebP, MP4 and MOV content was never checked; empty files were accepted; file names were not checked; images could be 15 MB. | Content checks for every type. TXT/CSV must not contain binary data. Empty files and bad names are rejected. Images are capped at 5 MB. Downloads are sent as `attachment` with `CSP: sandbox`. |
| 10 | Low | **Unvalidated values caused server errors.** Invalid dates in filters returned HTTP 500. | Now a clean 400. Duplicate-key errors name the field in plain words instead of exposing the database index name. |
| 11 | Low | **Money rounding.** Amounts with more than two decimals were left to the database to round. | The server rounds to cents and rejects NaN, Infinity, negatives and amounts over the cap. `spent` and `remaining` are always computed on the server, and any client-sent values are ignored (tested). |
| 12 | Low | **Defense in depth.** A CLIENT account could in theory be given staff permissions through a per-user override, and settings writes had no staff check. | Client accounts are capped at the client permission set no matter what overrides exist. Settings writes now also require a staff account. |
| 13 | Info | Unused package `dayjs` in the server. | Removed. |

## 3. Action needed from you

1. **Lock down the database** (two minutes). Run this from PowerShell and enter the root password from `%LOCALAPPDATA%\Packages\AnthropicPBC.Claude_fnn82j28hfe8t\LocalCache\Local\mysql84\root-password.txt` (the Claude app stores its files in this folder; it is not under `%LOCALAPPDATA%\mysql84`) when asked:
   ```
   Get-Content server\security\lockdown-db.sql | & "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -uroot -p -h127.0.0.1
   ```
   I couldn't run this for you: the permission system blocked me from reading the root password, which is correct behavior. Afterwards, restart the API and run `npm test` in `server/` to confirm everything still works.
2. **Before going to production:**
   - Remove `SEED_ADMIN_PASSWORD` and `SEED_DEMO_PASSWORD` from the production environment (the server warns on startup until you do).
   - Use `https://` URLs (the server refuses to start otherwise).
   - Set `TRUST_PROXY` to the number of proxies in front of the API.
   - Add SMTP credentials with `server/set-smtp.ps1` so password-reset codes can be emailed (see [PASSWORD-RESET.md](PASSWORD-RESET.md) §6).
3. **AI key:** keep using `server/set-ai-key.ps1`. The key stays in `server/.env`, and no API response ever returns it (tested).

## 4. Everything that was asked for, one by one

| Request | Status | Where / how it was verified |
|---|---|---|
| Auth done right | ✅ | Lockout, session-fixation fix, idle timeout, logout kills the session, a password change revokes other sessions. Tests: `lockout`, `sessions:*` |
| Hide API keys on the server | ✅ | Already server-only. Test `secrets` checks API responses for the real `.env` values; the client bundle contains only variable *names* in help text. |
| Lock down the database | ⚠️ script ready | `lockdown-db.sql` (run it, §3). MySQL already listens on 127.0.0.1 only. |
| Enforce HTTPS | ✅ | `enforceHttps` + HSTS. Checked against a real production-mode server: 308 redirect, 403 on HTTP writes. |
| Hash every password | ✅ | bcrypt cost 12 everywhere, through a single `hashPassword()`. Test checks every row in `users`. |
| Validate forms server side | ✅ | zod on every write. New money and URL rules. Junk input returns 400, not 500. |
| Block XSS | ✅ | Fix #1. React escaping. The chat's Markdown renderer strips unsafe URLs. Strict CSP in production; API responses send `default-src 'none'`. |
| Log suspicious activity | ✅ | New `securityEvent()`: one JSON line on stdout plus an audit row `security_*`, shown under **Activity logs**. It records CSRF/Origin rejections, rate-limit hits, lockouts, unknown-account logins, permission denials, rejected reset links, rejected uploads, forged session tokens, and scanner probes (`/.env`, `/.git`, `wp-admin`…). |
| Lock down admin routes | ✅ | Tests: employees and clients get 403 on settings, users, activity and integrations; a manager can't create an admin or promote themself. |
| Parameterized queries | ✅ | Every query goes through Prisma. The one raw query is a static `SELECT 1` tagged template. SQL-injection test passes. |
| Check env variables | ✅ | `checkEnv()` validates URLs, the key format and placeholder keys, a root DB user, https-only production, no demo data in production, and warns about leftover seed passwords. Unit-tested. |
| Rate limiting | ✅ | API 600/min. Login 20 per 15 min. Sign-up and forgot-password 10/hour. AI 20/min per user. Uploads, imports, exports and PDFs 60 per 10 min per user. |
| Restrict CORS | ✅ | Only `CLIENT_URL`/`APP_URL`, with credentials and an explicit list of methods and headers. Tested with a foreign origin. |
| Security headers | ✅ | HSTS, CSP, X-Frame-Options DENY, nosniff, a strict Referrer-Policy, Permissions-Policy, Cache-Control no-store on the API, and no `X-Powered-By`. |
| Secure session cookies | ✅ | HttpOnly, SameSite=Lax, Secure plus the `__Host-` prefix in production. The token is stored only as a hash. |
| CSRF protection | ✅ | Double-submit token (`SameSite=Strict` cookie) plus a new Origin/Referer check. The token is rotated on login and logout. |
| Expire password reset links | ✅ | Now an emailed code: 5 minutes, single-use, newest only; the reset token lasts 10 minutes (tests `reset OTP`, `reset tokens`). |
| Restrict uploads by type and size | ✅ | Fix #9 (test `uploads:*`). |
| Verify prices on the server | ✅ | Fix #11. There is no checkout in the app, so "prices" means budgets, expenses and metric spend. |
| Turn off debug in production | ✅ | No `debug` field in production errors, no request logging, Prisma logs errors only, no source maps in the client build. |
| Update vulnerable dependencies | ✅ | 0 vulnerabilities in server and client. |
| Remove unused packages | ✅ | `dayjs` removed from the server. Every other package is in use. |
| Check for exposed files | ✅ | Uploads are never served statically; `.env` and `.git` return 404. `.gitignore` now also covers `*.pem`, `*.key`, `*.p12`, `root-password*`. |
| Scan Git history for leaked secrets | ✅ N/A | The project isn't a Git repository yet, so there's no history. Scanned the working tree instead: no key patterns, and none of the real `.env` values appear in any other file. |
| Revoke and replace leaked keys | ✅ N/A | Nothing leaked, so nothing to revoke. |
| Full review + test every fix | ✅ | See §5. |

## 5. Test results

```
server> npm run test:security   → 26/26 pass
server> node --test test/api.test.js → 14/14 pass
```

The production-mode check ran with NODE_ENV=production and https URLs:
- http GET → 308 redirect to https;
- http POST → 403 "HTTPS is required";
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`;
- `__Host-mm_csrf` cookie with Secure and SameSite=Strict;
- the SPA gets a strict CSP;
- with http URLs, the server refuses to start.

The browser smoke test (Edge) passed:
- UI login works through the new CSRF code;
- the session cookie can't be read by JavaScript;
- a write succeeds with the token;
- `safeUrl('javascript:…')` is blocked;
- no page errors.

## 6. Files changed

**Server**
- `src/app.js`
- `src/config/env.js`
- `src/middleware/security.js`, `auth.js`, `upload.js`, `error.js`
- `src/utils/security-log.js` (new)
- `src/utils/query.js`
- `src/modules/auth/controller.js`, `routes.js`
- `src/modules/users/controller.js`
- `src/modules/clients/controller.js`
- `src/modules/budget/controller.js`
- `src/modules/system/routes.js`
- `package.json`
- `test/security.test.js` (new)
- `security/lockdown-db.sql` (new)

**Client:** `src/lib/api.js`, `src/pages/ClientDetail.jsx`

**Root:** `.gitignore`

## 7. Known trade-offs

- **Account lockout cuts both ways.** Someone who knows a username can lock that account for 15 minutes by entering wrong passwords on purpose. This is the usual trade-off, and the per-IP limit keeps it small.
- **Proxy setting matters.** `TRUST_PROXY=1` assumes one proxy in front of the API, which is normal for production. If the API is ever exposed directly with no proxy, set it to `0` so nobody can fake their IP to dodge rate limits.
- **`style-src 'unsafe-inline'` remains** in the CSP, because the chart library uses inline styles. Scripts are still restricted to `'self'`.
