# Forgot password: email code (OTP) — delivery notes

**Date:** 2026-12-05
**Status:** Built, configured and tested end to end, including delivery to a real Gmail inbox through Gmail SMTP.

---

## 1. How it works

```
/forgot-password      →  /verify-code             →  /reset-password      →  /login
enter email              6 boxes, paste, timer       new password             "password was reset"
POST /auth/forgot-password  POST /auth/verify-otp     POST /auth/reset-password
```

1. **The user enters an email.**
   - The server answers the same way for every address, so nobody can find out which emails have accounts.
   - If the account exists and is active, the server creates a random 6-digit code and emails it.
2. **The user enters the code.**
   - A correct code returns a reset token. The token lasts 10 minutes and works only once.
   - The code itself is used up at that moment.
3. **The user picks a new password.**
   - It is stored with bcrypt (cost 12), the same as the rest of the app.
   - Every open reset token and code for that user is cancelled.
   - The user is signed out on all devices.
   - They land on the login page with a success message.

## 2. Features

| Area | What's there |
|---|---|
| Forgot Password page | Email field, three-line explanation, validation messages, loading spinner, "Back to sign in", three-step progress bar |
| Email | Real SMTP via nodemailer. Branded HTML template (Lumen colors, company name from Settings, 6 digit boxes, expiry badge, "ignore if this wasn't you"), plus a plain-text version. Arabic or English, based on the user's language setting |
| Code page | 6 boxes that move focus as you type. Backspace goes back; arrow keys move. Pasting a full code (even with spaces) fills all boxes. Browser/phone `one-time-code` autofill works. The code is checked as soon as the 6th digit is entered. Shows a 5:00 expiry timer and a 60-second resend timer. Wrong codes shake the boxes and show an error |
| Reset page | Password and confirm fields, show/hide, 3-level strength bar, live checklist (10+ chars, upper, lower, number — the same rules the server enforces), match check, animated success check mark |
| Motion | Fade/slide-in for each step, button hover lift, shake on error, drawn check mark. All motion turns off for users with "reduce motion" set |
| Layout | Checked on desktop (1280), tablet (768) and mobile (375), in English and Arabic (RTL) |

## 3. Security

| Requirement | How |
|---|---|
| Secure random code | `crypto.randomInt(0, 1_000_000)` (OS CSPRNG), zero-padded |
| Code never stored as plain text | HMAC-SHA256 with a key derived from `ENCRYPTION_KEY` (HKDF). A stolen database alone can't be used to recover or guess codes offline |
| 5-minute expiry | `expiresAt` is checked on every verify |
| 60 s resend wait | Enforced on the server while the last code is still live. If the last code was already used up, a new one can go out at once |
| Max 5 codes per hour per account | Stops email bombing |
| Max 5 wrong guesses per code | Counted atomically in the database, so parallel requests can't exceed it. On the 5th wrong guess the code is cancelled |
| Per-IP limits | `forgot-password`: 10 per hour. `verify-otp`: 15 failures per 15 minutes. `reset-password`: 20 per 15 minutes |
| No user enumeration | Same response for every email. The email is sent *after* the response, so timing doesn't reveal anything either. A wrong code and an unknown email get the same error |
| No reuse / replay | A code is consumed exactly once (conditional update). The reset token is single-use, and requesting a new code cancels older codes and tokens |
| Users can only reset their own account | The reset token is bound to the user whose email received the code |
| Email failures | If SMTP rejects or times out, the code is cancelled, the error is logged, and a `security_otp_email_failed` entry appears under **Activity logs**. The user can resend after 60 s |
| No secrets in the frontend | SMTP credentials live only in `server/.env`. The API never returns them |
| HTTPS | In production the server refuses to start without https URLs. SMTP requires TLS (port 465) or STARTTLS (port 587), with TLS 1.2 or newer |
| Audit trail | `password_reset_requested`, `password_reset_verified`, `password_reset`, and security events (`otp_wrong`, `otp_locked`, `otp_rejected`, `otp_resend_too_soon`, `otp_hourly_cap`, `reset_unknown_account`) |

## 4. Files

**New**
- `server/src/modules/auth/otp.js`: send and verify endpoints
- `server/src/services/mail/mailer.js`: SMTP transport
- `server/src/services/mail/templates.js`: HTML/text email (EN/AR)
- `server/prisma/migrations/20261205094400_password_reset_otp/`
- `server/set-smtp.ps1`: sets up email credentials with the password hidden
- `client/src/pages/auth/VerifyCode.jsx`
- `client/src/pages/auth/recovery.jsx`: shared state, steps bar, password rules, countdown
- `client/src/i18n/ar/recovery.js`: Arabic text

**Changed**
- `server/prisma/schema.prisma`: new `PasswordResetOtp` model
- `server/src/modules/auth/controller.js`: old reset-link sender removed; reset and password change now also cancel codes
- `server/src/modules/auth/routes.js`: `/forgot-password` now sends a code; new `/verify-otp`
- `server/src/middleware/security.js`: `otpLimiter`
- `server/src/config/env.js`: SMTP variables and checks
- `server/src/index.js`: SMTP check at startup; hourly cleanup of old codes
- `server/.env.example`
- `server/package.json`: `nodemailer`; `npm test` now runs the suites one after another
- `server/test/security.test.js`, `server/test/api.test.js`
- `client/src/pages/auth/ForgotPassword.jsx`, `ResetPassword.jsx`, `Login.jsx`, `Register.jsx` (now shares the strength meter)
- `client/src/App.jsx`: `/verify-code` route
- `client/src/index.css`: step animations and the code-box style
- `client/src/i18n/ar.js`

## 5. Database

One new table, `password_reset_otps`:

| Column | Notes |
|---|---|
| `id` | |
| `userId` | Foreign key to `users`, cascade delete |
| `codeHash` | |
| `attempts` | |
| `expiresAt` | |
| `consumedAt` | |
| `ip` | |
| `createdAt` | |

There is an index on (`userId`, `createdAt`). The existing `password_reset_tokens` table is reused for the 10-minute reset token. Rows older than 24 hours are deleted hourly.

- **Already applied** to your local database.
- **On another machine or in production:** `cd server`, then `npm run db:deploy`.

## 6. What you need to do: email credentials

Run this in PowerShell from the project folder. It asks for the provider, username and password (the password is typed hidden) and writes them to `server/.env`:

```powershell
powershell -ExecutionPolicy Bypass -File server\set-smtp.ps1
```

Then restart the API. On startup it prints `Email: SMTP ready (...)` if the login worked, or the exact error if it didn't.

**What to enter, by provider:**

| Provider | Host / port | Username | Password |
|---|---|---|---|
| **Gmail** (simplest for testing) | `smtp.gmail.com` / 465 | Your Gmail address | A 16-character **App Password**, not your normal password. Turn on 2-Step Verification, then create one at myaccount.google.com/apppasswords |
| Outlook / Office 365 | `smtp.office365.com` / 587 | Your address | Account password or app password (your admin must allow SMTP AUTH) |
| SendGrid | `smtp.sendgrid.net` / 587 | `apikey` | A SendGrid API key with Mail Send permission |
| Other (Mailgun, Brevo, Amazon SES, Zoho…) | From the provider | From the provider | From the provider |

**For production,** use a transactional provider (SendGrid, Mailgun, Brevo, SES) with your own domain verified (SPF and DKIM), so codes don't land in spam. Gmail limits you to about 500 emails a day.

**Environment variables:**
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`: `true` for 465
- `SMTP_USER`
- `SMTP_PASS`
- `MAIL_FROM`: for example `"Lumen <no-reply@yourdomain.com>"`

## 7. Test results

**Automated:** `cd server`, then `npm test`. **41 of 41 pass**: 27 security tests and 14 API tests. The new tests cover:
- the same response for known and unknown emails;
- a hashed code with a 5-minute expiry;
- the 60-second resend wait;
- the 5-per-hour cap;
- a malformed code;
- an expired code;
- 5 wrong guesses locking the code (even the right code fails afterwards);
- an older code no longer working once a new one is sent;
- a correct code working exactly once;
- a reset token working exactly once;
- the old password being refused and the new one accepted after reset;
- bcrypt cost 12.

**End to end in the browser, with real SMTP delivery:** I used a local SMTP server, because your own mail credentials aren't set yet. The app sent real email over SMTP; I read each code from the delivered email.

| # | Check | Result |
|---|---|---|
| 1 | Forgot Password page opens; an empty email shows a validation error | ✅ |
| 2 | Registered email gives "code sent" and opens the code page | ✅ |
| 3 | A real email is delivered, with the branded template, code and expiry | ✅ |
| 4 | A wrong code is rejected, the boxes shake and clear, and an error shows | ✅ |
| 5 | Pasting the full code fills all boxes, verifies, and moves to step 3 | ✅ |
| 6 | The same code used again is rejected (HTTP 400) | ✅ |
| 7 | Weak password shows the checklist in red; mismatched confirmation shows "do not match" | ✅ |
| 8 | Reset succeeds and shows the success animation, then the login page with a success banner and toast | ✅ |
| 9 | Old password → 401, new password → 200 | ✅ |
| 10 | Resend stays disabled for 60 s, then sends a new code; the new code works | ✅ |
| 11 | Expired code is rejected | ✅ (automated test) |
| 12 | Mobile (375 px) in Arabic RTL; tablet (768 px); desktop | ✅ |
| 13 | SMTP server down: the user still sees the neutral answer, the code is cancelled, and the error is logged | ✅ |
| 14 | No SMTP configured: a clear "temporarily unavailable" message (HTTP 503) | ✅ |

**Real inbox (2026-12-05):** with Gmail SMTP configured, the API started with `Email: SMTP ready`, and a code requested from the Forgot Password page arrived in the owner's Gmail inbox. The temporary account used for this test was deleted afterwards.

**Note:** `npm audit` reports 6 moderate advisories for `glob`, which comes in through `exceljs` → `archiver`. This is not from `nodemailer`. npm's only automatic fix would downgrade exceljs to 0.3.0 and break Excel export, so I left it alone. The advisory only affects glob's `ignore` option with brace-containing paths, which the app doesn't use.
