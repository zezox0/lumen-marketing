# Lumen — AI‑Powered Marketing Management Platform

A full marketing operating system for agencies and in‑house teams: campaigns, audiences, clients, people and permissions, tasks, budgets, content, calendar, reports, Excel/CSV/PDF import‑export, a real AI assistant grounded in your own data, and official integrations for Google Ads, Meta (Facebook/Instagram) and WhatsApp Business.

| Layer | Stack |
|---|---|
| Frontend | React 19 + Vite, JavaScript, Tailwind CSS v4, React Router, Axios, Recharts, Lucide, React Hook Form + Zod, react‑markdown |
| Backend | Node.js + Express 5 (ES modules), REST, Zod validation, Helmet, rate limiting |
| Database | MySQL 8.4 + Prisma ORM 6 (migrations + seed) |
| Files | ExcelJS (xlsx), PapaParse (csv), PDFKit (pdf), Multer (uploads with magic‑byte checks) |
| AI | Anthropic Claude (`@anthropic-ai/sdk`, default `claude-opus-5-5`) or OpenAI, streamed over SSE, with permission‑scoped database tools |

---

## Quick start

Requirements: Node.js 20+ (tested on 26), MySQL 8+.

```bash
# 1. install
npm run install:all

# 2. configure
cp server/.env.example server/.env     # then fill DATABASE_URL, ENCRYPTION_KEY, SEED_ADMIN_* …

# 3. database
npm run db:deploy          # apply migrations (use db:migrate during development)
npm run db:seed            # roles, permissions, company settings, initial admin (+ demo data if SEED_DEMO_DATA=true)

# 4. run (two terminals)
npm run dev:api            # http://localhost:4000
npm run dev:web            # http://localhost:5173  (proxies /api to the API)
```

Sign in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. With `SEED_DEMO_DATA=true`, demo users are created that share `SEED_DEMO_PASSWORD`: `maya.chen` (manager), `liam.ortiz`, `sara.haddad`, `noah.kim`, `ava.rossi`, `omar.farouk` (employees with different grants) and `client.northwind` (client portal).

**Production:** `npm run build`, set `NODE_ENV=production`, `CLIENT_URL`/`APP_URL` to your HTTPS domain, then `npm start` — the API serves `client/dist` and enables secure cookies and a strict CSP.

### Local setup used during development
This machine had MySQL 8.4 installed via `winget install Oracle.MySQL`, initialised as a user process (no Windows service):

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe" --defaults-file="$env:USERPROFILE\lumen-database\my.ini" --console
```
Data lives in `%USERPROFILE%\lumen-database\data`; the root password is in `%USERPROFILE%\lumen-database\root-password.txt`; the app connects as the `mkt_app` user from `server/.env`. To run it as a service instead: `mysqld --install MySQL84 --defaults-file=…` from an elevated prompt.

---

## Features

- **Dashboard** — KPIs, performance trend, status mix, budget vs spend, platform mix, audience growth, activity, deadlines, top campaigns, rule‑based *needs attention*, budget alerts, task overview and on‑demand **AI insights**. Every number is computed from the database for the signed‑in user.
- **Campaigns** — grid/table views, search, filters, sorting, pagination, create/edit/duplicate/delete, status changes, assignments, audiences, attachments, PDF export, and a 9‑tab workspace (Overview, Performance, Audience, Budget, Team, Content, Tasks, Timeline, Activity).
- **Audiences** — segments with demographics, interests, behaviours, platform and size; analytics, side‑by‑side compare (2–4), campaign linking, Excel/CSV import.
- **Clients** — profiles with campaign history, budget summaries, documents, client reports.
- **Employees & teams** — accounts, roles, activation, teams, workload score, and a granular permission editor.
- **Tasks** — kanban (drag & drop) and list views, overdue tracking, campaign/employee lists.
- **Budget & expenses** — totals, utilisation, warnings at a configurable threshold, per‑campaign comparison, category and monthly breakdowns, receipts.
- **Content Studio** — Idea → Draft → In Review → Approved → Published workflow board, schedule list, assets.
- **Marketing calendar** — month/week/day, campaign/task/content/event layers, campaign and employee filters, custom events.
- **Reports & analytics** — 10 report types with filters, charts, tables, print view, PDF/XLSX/CSV export, saved reports, and approval for the client portal. Performance analytics split every number by data source.
- **Import/export** — xlsx/csv export for campaigns, audiences, clients, employees, tasks, budgets, expenses and reports; guided import (upload → column mapping → validation with errors and duplicate detection → confirm → summary) for campaigns, audiences, clients, tasks and expenses, plus downloadable templates.
- **AI assistant** — full page with history (create, rename, delete, clear, search), streaming Markdown answers, copy/retry/stop, and a floating panel (Ctrl+J) that knows the current page.
- **Integrations center** — Google Ads, Facebook & Meta Ads, Instagram, WhatsApp Business; connect/disconnect/configure/sync with verified status only. Connected ad accounts sync by themselves once a day (from 6:00 company time; `server/src/integrations/autoSync.js`), and managers are told if a login expires.
- **Client portal** — a separate, restricted workspace for client accounts.
- **Public landing page** (`/welcome`) — what the platform does, features, how it works, security and FAQ, with sign-in and sign-up. Visitors who open `/` while signed out land here.
- **Self-service sign-up** (`/register`) — visitors request an account; it is created **inactive with the read-only Employee role** and an admin/manager is notified. It appears under *Employees → Pending approval*, and it can sign in only after someone approves it. Admins can switch public sign-up off in *Settings → Company*. The API answers the same way whether or not the email is already registered, so it can't be used to discover accounts.
- **English / Arabic** — switch from the top bar, the account menu, the landing and auth pages, the client portal or *Settings → Appearance*. Arabic switches the whole layout to right-to-left (logical CSS properties, mirrored icons, Arabic font, Arabic month/day names). The choice is saved in the browser and on the user's profile. The AI assistant replies in the language you write in.
- **Responsive** — every page was checked automatically for horizontal overflow at phone (375 px), tablet (768 px) and desktop widths, in both languages.
- **Activity logs, settings, light/dark/system theme, responsive layout.**

---

## Companies (multi-company workspaces)

Lumen hosts many companies. Each company is a private workspace: its campaigns, clients, people, budgets, reports, integrations and activity log are invisible to every other company.

- **Sign-up as a company owner:** choose "I own a company", confirm the email with a 6-digit code, and the workspace opens with you as its owner (staff no. EMP-0001).
- **Employees join two ways:** an **email invitation** from Employees → Invite (they pick a password and are in, already approved), or the **company code** (Employees shows it, e.g. `K7QM-4XRP`, plus a share link): they ask to join and the owner approves. Join requests can be closed, and the code regenerated, at any time.
- **Staff numbers** (EMP-0001, EMP-0002 …) are handed out per company on approval or invitation, and appear in Employees and the Excel export.
- **The owner's account** can't be demoted, deactivated or deleted.
- **How isolation is enforced:** `server/src/db/tenant.js` is a Prisma extension that every query goes through. It adds the signed-in user's company to every read/update/delete, stamps it on every new row, and rejects ids that belong to another company (so a `clientId` from another workspace can't be linked in). `server/test/tenant.test.js` checks this from both sides.
- **Platform admin** (`/platform`, temporary for the demo): the platform operator sees every company with its owner and counts, and can suspend or reactivate a company. Remove `server/src/modules/platform`, `client/src/pages/Platform.jsx` and their route/sidebar entries when it's no longer needed.

## Security model

- **Authentication**: bcrypt (cost 12) password hashes; random 256‑bit session tokens stored *hashed* in `sessions`; HTTP‑only, `SameSite=Lax` (and `Secure` in production) cookie; session list + revoke; password change revokes other sessions; reset tokens are hashed, single‑use and expire after 1 hour. Login is rate limited and timing‑equalised.
- **CSRF**: double‑submit token (`mm_csrf` cookie ↔ `X-CSRF-Token` header) on every state‑changing request.
- **Authorization** is enforced on the server only:
  - `requirePermission(...)` gates every route by granular permission.
  - `server/src/services/scope.js` is the single place that defines row‑level visibility. Admin/Manager see everything; employees see campaigns they're assigned to (directly or via a team) and only their own tasks unless granted `manage_tasks`; clients see only their own client's campaigns flagged *visible in portal*, only approved/published content, and budgets only when explicitly shared. The same scope functions feed APIs, search, exports, reports and the AI tools.
  - Privilege escalation guards: only admins manage admins or grant `manage_settings`/`manage_employees`; nobody edits their own role/permissions or deactivates themselves; the last admin can't be removed; managers can't grant permissions they don't hold.
- **Input**: Zod validation on every write; Prisma parameterised queries (no raw SQL with user input).
- **Uploads**: extension + MIME allow‑lists, magic‑byte verification, random stored names, size limits, downloads only by stored basename with `nosniff`. Spreadsheet imports are parsed in memory, capped at 5,000 rows, and cells starting with `= + - @` are neutralised on export (formula injection).
- **Secrets**: API keys and OAuth tokens never reach the browser; OAuth tokens are encrypted at rest with AES‑256‑GCM (`ENCRYPTION_KEY`); settings pages only show *whether* a secret is set. OAuth uses a server‑side `state` bound to the user with a 10‑minute expiry.
- **Errors**: centralised handler, no stack traces in production responses. Helmet headers and API‑wide rate limiting.
- **Audit**: logins (incl. failures), logouts, CRUD on campaigns/clients/audiences/tasks/expenses/content/events, budget and permission changes, assignments, integrations, imports, exports and AI usage are written to `activity_logs`.

### Roles & permissions
Permissions: `view_campaigns, create_campaigns, edit_campaigns, delete_campaigns, assign_campaigns, view_audiences, manage_audiences, view_clients, manage_clients, view_budgets, manage_budgets, view_reports, export_reports, manage_employees, manage_tasks, update_own_tasks, manage_content, manage_integrations, view_activity_logs, manage_settings, use_ai_assistant`.

| Role | Defaults |
|---|---|
| Admin | everything (always) |
| Manager | everything except `manage_settings` |
| Employee | read‑only: `view_campaigns, view_audiences, view_reports, use_ai_assistant` — everything else is granted per user |
| Client | `view_campaigns, view_reports, view_budgets` (portal only, further limited by scope) |

Per‑user overrides can grant or revoke any permission (`user_permissions.granted`).

---

## AI assistant

```
AI_PROVIDER=anthropic        # or openai
AI_API_KEY=sk-...
AI_MODEL=claude-opus-5-5     # optional; default per provider
AI_EFFORT=medium             # Anthropic effort: low | medium | high
```

- All calls happen on the server (`server/src/ai`). The browser only talks to `/api/ai/*`.
- The model gets **read‑only tools** (`server/src/ai/tools.js`): overview, list/compare campaigns, campaign details, needs‑attention, budget summary, expense breakdown, performance, clients, audiences, tasks. Each tool runs with the requesting user's scope; tools the user has no permission for are not offered at all, so unauthorised data is never sent to the provider.
- The system prompt forbids inventing data, requires saying when data is unavailable, and flags manual/imported metrics as unverified. The assistant cannot change data; it proposes plans the user applies.
- Conversations and messages are stored in `ai_conversations` / `ai_messages` and are private to their owner.
- With Anthropic, the server enables adaptive thinking and the server‑side refusal fallback (`fallbacks: "default"`) for supported models.
- Without a key, the UI shows a clear "not configured" state and the rest of the app works normally. Responses are never faked.

---

## Integrations

Status is `CONNECTED` **only** after the provider's API accepted the credentials (a real verification call). Synced metrics are stored with their source (`GOOGLE_ADS`, `META_ADS`, `META_ORGANIC`) and are always shown separately from `MANUAL` / `IMPORTED` data.

**Google Ads** — Google Cloud OAuth client (Web) + Google Ads API enabled + developer token. Redirect URI: `{APP_URL}/api/integrations/oauth/google/callback`. Set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_ADS_DEVELOPER_TOKEN` (+ `GOOGLE_ADS_LOGIN_CUSTOMER_ID` for MCC). After connecting: *Configure* → choose accounts → *Sync now* imports campaigns and 30 days of daily impressions, clicks, conversions, cost (CTR/CPC derived). Refresh tokens are used automatically.

**Facebook / Instagram / Meta Ads** — Meta app with Facebook Login + Marketing API; scopes `ads_read, business_management, pages_show_list, pages_read_engagement, read_insights, instagram_basic, instagram_manage_insights` (App Review needed for production). Redirect URI: `{APP_URL}/api/integrations/oauth/meta/callback`. Set `META_APP_ID`, `META_APP_SECRET`. Ad accounts sync daily campaign insights (impressions, reach, clicks, spend, conversions from actions); Pages and linked Instagram Business accounts sync organic follower/media snapshots. Instagram shows as connected only when the API returns a linked Instagram Business account.

**WhatsApp Business (Cloud API)** — nothing in `server/.env`: **each company connects its own number** from Integrations with its phone number ID, WhatsApp Business Account ID and a system-user token (`whatsapp_business_messaging` + `whatsapp_business_management`). The details are checked with Meta before anything is saved, and the token and app secret are stored encrypted (AES-256-GCM) and never shown again. Messages are sent only from the Integrations page, using approved templates, after an explicit confirmation (`confirm: true` is required by the API). To receive replies, each company has its own webhook, `GET/POST {APP_URL}/api/webhooks/whatsapp/<id>`, checked with that company's verify token and app secret (`X-Hub-Signature-256`), and it can only write to that company. No unofficial automation is used.

**Setup:** step-by-step (Arabic) in `INTEGRATIONS-SETUP.md`; `server/set-integrations.ps1` saves the credentials with secrets typed hidden.

New providers go in `server/src/integrations/providers/` and the `CATALOG` in `server/src/integrations/index.js`.

---

## Project structure

```
server/
  prisma/schema.prisma      # 34 models: users, roles, permissions, campaigns, metrics, audiences, …
  prisma/migrations/        # SQL migrations
  prisma/seed.js            # roles/permissions/admin (+ optional demo data)
  src/config/               # env validation (zod), permission catalogue
  src/middleware/           # auth, permissions, CSRF, rate limits, uploads, errors
  src/services/             # scope (row-level security), finance, insights, dashboard, reports
  src/services/io/          # xlsx/csv/pdf renderers, entity export/import definitions, importer
  src/ai/                   # providers (anthropic, openai), tools, prompt
  src/integrations/         # provider clients (googleAds, meta, whatsapp) + service
  src/modules/<area>/       # routes + controllers per feature
  test/api.test.js          # end-to-end API tests
client/
  src/components/ui/        # design system: buttons, fields, cards, badges, modals, feedback
  src/components/data/      # DataTable, Pagination, FilterBar, Board (kanban)
  src/components/charts/    # Recharts wrappers (validated palette, light/dark)
  src/components/forms/     # FormModal (RHF + zod) and entity form definitions
  src/components/io/        # ExportMenu, ImportWizard
  src/components/ai/        # ChatView, FloatingAssistant
  src/components/layout/    # Sidebar, Topbar (search, notifications, quick actions), AppLayout
  src/pages/                # one file per screen; campaign/ tabs; portal/ client workspace
```

### API overview (all under `/api`)
`auth` (login, logout, me, profile, change/forgot/reset password, sessions) · `campaigns` (+ duplicate, assignments, audiences, timeline, performance, metrics, attachments) · `audiences` (+ analytics, compare, campaigns) · `clients` (+ documents) · `users`, `teams` (+ permissions, avatar) · `tasks` · `budget` (summary, expenses, receipts) · `content` (+ assets) · `calendar` (feed, events) · `reports` (types, run, export, saved, approve) · `analytics` (dashboard, performance) · `io` (export, import fields/template/parse/validate/commit, campaign PDF, jobs) · `ai` (status, conversations, messages SSE, retry, insights) · `integrations` (list, connect, OAuth callback, disconnect, accounts, sync, WhatsApp templates/send/messages) · `portal/overview` · `search` · `notifications` · `activity` · `settings` (company, logo, system status) · `webhooks/whatsapp`.

---

## Translations

`client/src/i18n/` holds a small i18n layer: the English text is the key, and `t('Text')` returns the Arabic entry or falls back to English. Shared components (buttons, fields, tables, modals, badges, toasts, charts) translate the strings they receive, so new screens are mostly translated automatically once the text is added to `client/src/i18n/ar/*.js`. Data you enter (campaign names, notes) and AI answers are not machine-translated.

## Testing

```bash
npm run dev:api        # in one terminal, with demo data seeded
npm test               # 73 API, security and company-isolation tests (server/test)
```
They cover authentication and CSRF, public sign-up with admin approval and closing sign-up, role permissions, dashboard calculations, campaign scoping for employees and clients, CRUD + PATCH semantics + budget maths + audit log, client portal isolation, privilege escalation, report and file exports (PDF/XLSX/CSV), import validation and duplicate detection, honest integration/AI status, and scoped global search, the email sign-in code (2FA) and the password-reset code.

### Browser tests (Playwright)

```bash
npm run dev:api & npm run dev:web     # both dev servers, demo data seeded
cd e2e && npm install                  # once
npm run test:e2e                       # from the repo root: 9 tests in Microsoft Edge
```
They drive the real interface: sign-in (right and wrong password), redirect to sign-in, creating a campaign and finding it, the date-order check in the form, an employee blocked from admin pages and limited to their campaigns, switching to Arabic (right-to-left), and downloading a PDF report. Test data is removed afterwards. Set `E2E_BROWSER=chrome` to use Chrome.

## Progress checklist

- [x] Project setup, MySQL, Prisma schema, migrations, seed
- [x] Auth (sessions, CSRF, rate limits, password change/reset), RBAC + granular permissions, row‑level scoping
- [x] Design system, app shell, light/dark, responsive, loading/empty/error states
- [x] Dashboard, campaigns + workspace, audiences, clients, employees/teams/permissions
- [x] Tasks, budget/expenses, calendar, content studio
- [x] Reports, performance analytics, saved/approved reports
- [x] Excel/CSV/PDF export, guided Excel/CSV import
- [x] AI assistant (Anthropic/OpenAI, streaming, scoped tools, history, floating panel)
- [x] Google Ads, Meta, Instagram, WhatsApp integration architecture with verified status
- [x] Activity logs, settings, client portal
- [x] End‑to‑end API tests, browser verification
- [x] Playwright browser tests (`e2e/`)
- [x] Multi-company workspaces: owner sign-up, invitations, company code, staff numbers, platform admin
- [x] Two-step sign-in with an emailed code (Settings → Security)
- [x] Weekly summary email with AI recommendations (Sundays; Settings → Notifications)
- [x] Restore demo data button for presentations (Settings → System, demo mode only)

### What still needs your input
- **AI**: set `AI_API_KEY` (and optionally `AI_MODEL`) — then restart the API.
- **Google Ads / Meta**: create the developer apps and credentials listed above; the code paths are implemented but could not be exercised against the live APIs without credentials.
- **Email delivery**: set the SMTP settings with `server/set-smtp.ps1`. Password-reset codes, sign-in codes, budget alerts and the weekly summary all use it.
- **WhatsApp**: each company enters its own number in Integrations. Tested against a simulated Meta API, not yet with a live number. Receiving replies needs a public HTTPS URL.
