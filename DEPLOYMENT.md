# رفع منصة Lumen على الإنترنت

الموقع كله (الواجهة والـ API) بيشتغل من سيرفر واحد على بورت واحد. السيرفر في وضع الإنتاج بيعرض ملفات الواجهة المبنية من `client/dist`، وبيفعّل الكوكيز الآمنة وسياسة CSP، وبيحوّل أي طلب HTTP لـ HTTPS.

**اتجرب على الجهاز (2026-12-12):** السيرفر اشتغل بـ `NODE_ENV=production`، وده اللي اتأكدنا منه:
- الصفحة الرئيسية والروابط المباشرة (زي `/campaigns/1`) بترجع 200.
- رأس CSP ورأس HSTS موجودين.
- طلب HTTP العادي بيتحول لـ HTTPS (308).

ملف Docker نفسه ما اتبناش على الجهاز، لأن Docker مش متثبت عليه.

## المطلوب

- **قاعدة بيانات MySQL 8:** من الاستضافة، أو من `docker-compose.yml` المرفق.
- **دومين عليه HTTPS:** السيرفر بيرفض يشتغل في الإنتاج لو `CLIENT_URL` أو `APP_URL` مش بيبدأوا بـ `https://`.
- **متغيرات البيئة:** نفس اللي في `server/.env.example`. بتتكتب في لوحة الاستضافة، ومش بتترفع أبدًا مع الكود.

## الطريقة 1: استضافة جاهزة (Railway أو Render)

ده الأسهل للعرض في المناقشة.

1. ارفع المشروع على GitHub في مستودع **خاص** (Private). ملف `.gitignore` بيمنع رفع `.env` والملفات السرية.
2. في الاستضافة: اعمل مشروع جديد من مستودع GitHub. هي هتلاقي ملف `Dockerfile` وتبني منه لوحدها.
3. ضيف قاعدة MySQL من نفس الاستضافة، وانسخ رابطها في `DATABASE_URL`.
4. اكتب متغيرات البيئة (جدولها تحت).
5. بعد أول تشغيل، شغّل البيانات الأساسية مرة واحدة من الـ Shell بتاع الاستضافة: `cd /app/server && npm run db:seed`. ده بيعمل الأدوار والصلاحيات وحساب المدير.
6. اربط الدومين. الاستضافة بتدّي HTTPS لوحدها.

## الطريقة 2: سيرفر عليه Docker (VPS)

```bash
cp server/.env.example .env.production    # واملاه
echo "DB_PASSWORD=<كلمة مرور قوية>" > .env
docker compose up -d --build
docker compose exec app npm run db:seed   # أول مرة فقط
```

وبعد كده حط أمامه Caddy أو Nginx عشان HTTPS. مثال Caddy (سطر واحد في `Caddyfile`):

```
lumen.example.com { reverse_proxy localhost:4000 }
```

## متغيرات البيئة في الإنتاج

| المتغير | القيمة |
|---|---|
| `NODE_ENV` | `production` |
| `CLIENT_URL`، `APP_URL` | رابط الموقع بـ `https://` (الاتنين نفس الدومين) |
| `DATABASE_URL` | `mysql://user:pass@host:3306/marketing_platform` |
| `ENCRYPTION_KEY` | 64 حرف hex جديدة: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. **احفظها:** لو اتغيرت، الرموز المشفرة للتكاملات مش هتتفك |
| `SEED_ADMIN_EMAIL`، `SEED_ADMIN_PASSWORD` | حساب المدير الأول. غيّر كلمة المرور بعد أول دخول |
| `SEED_DEMO_DATA` | `false` (السيرفر بيرفض `true` في الإنتاج) |
| `SMTP_*`، `MAIL_FROM` | زي الإعداد الحالي. للإنتاج يُفضّل مزود بريد بدومينك (SendGrid / Brevo / Mailgun) |
| `AI_PROVIDER`، `AI_API_KEY`، `AI_MODEL` | إعدادات المساعد الذكي |
| `TRUST_PROXY` | `1` (الافتراضي) لما يكون فيه proxy واحد قدام السيرفر |

## بعد الرفع

- افتح `https://<الدومين>/api/settings/system-status` وانت داخل كمدير، واتأكد إن قاعدة البيانات والبريد والمساعد كلهم شغالين.
- **ملفات الرفع** (اللوجو، المرفقات، الإيصالات) بتتحفظ في `server/uploads`. في Docker محطوطة في volume اسمه `uploads`، فخليه ضمن النسخ الاحتياطي.
- **النسخ الاحتياطي لقاعدة البيانات:** فعّل النسخ اليومي من الاستضافة، أو استخدم `mysqldump` على الـ VPS.
