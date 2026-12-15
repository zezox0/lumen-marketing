/**
 * Email templates. Table-based layout with inline styles so it renders the same in
 * Gmail, Outlook and Apple Mail. Colors match the app's brand tokens (client/src/index.css).
 */
const INK = '#1a1b2e';
const MUTED = '#6b6f85';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const COPY = {
  en: {
    subject: (code, app) => `${code} is your ${app} verification code`,
    preheader: (min) => `Use this code to reset your password. It expires in ${min} minutes.`,
    title: 'Reset your password',
    hello: (name) => `Hi ${name},`,
    body: 'We received a request to reset the password for your account. Enter this verification code to continue:',
    expires: (min) => `This code expires in ${min} minutes and can be used only once.`,
    ignore: "If you didn't ask to reset your password, you can ignore this email. Your password won't change, and nobody can sign in with this code alone.",
    never: 'We will never ask you for this code by phone, chat or email.',
    footer: (app) => `You received this email because a password reset was requested for your ${app} account.`,
  },
  ar: {
    subject: (code, app) => `${code} هو رمز التحقق الخاص بك في ${app}`,
    preheader: (min) => `استخدم هذا الرمز لإعادة تعيين كلمة المرور. ينتهي خلال ${min} دقائق.`,
    title: 'إعادة تعيين كلمة المرور',
    hello: (name) => `مرحبًا ${name}،`,
    body: 'تلقّينا طلبًا لإعادة تعيين كلمة المرور لحسابك. أدخل رمز التحقق التالي للمتابعة:',
    expires: (min) => `ينتهي هذا الرمز خلال ${min} دقائق ويمكن استخدامه مرة واحدة فقط.`,
    ignore: 'إذا لم تطلب إعادة تعيين كلمة المرور، تجاهل هذه الرسالة. لن تتغير كلمة المرور، ولا يمكن لأحد تسجيل الدخول بهذا الرمز وحده.',
    never: 'لن نطلب منك هذا الرمز أبدًا عبر الهاتف أو الدردشة أو البريد.',
    footer: (app) => `وصلتك هذه الرسالة لأن هناك طلبًا لإعادة تعيين كلمة المرور لحسابك في ${app}.`,
  },
};

/** Wording for the sign-in code (two-step verification); everything else is shared with the reset email. */
const LOGIN_COPY = {
  en: {
    subject: (code, app) => `${code} is your ${app} sign-in code`,
    preheader: (min) => `Use this code to finish signing in. It expires in ${min} minutes.`,
    title: 'Your sign-in code',
    body: 'Your password was entered correctly. To finish signing in, enter this code:',
    ignore: "If you didn't just try to sign in, someone knows your password. Change it right away; without this code they can't get in.",
    footer: (app) => `You received this email because two-step verification is on for your ${app} account.`,
  },
  ar: {
    subject: (code, app) => `${code} هو رمز تسجيل الدخول إلى ${app}`,
    preheader: (min) => `استخدم هذا الرمز لإكمال تسجيل الدخول. ينتهي خلال ${min} دقائق.`,
    title: 'رمز تسجيل الدخول',
    body: 'تم إدخال كلمة المرور بشكل صحيح. لإكمال تسجيل الدخول أدخل هذا الرمز:',
    ignore: 'إذا لم تحاول تسجيل الدخول الآن، فهناك من يعرف كلمة المرور. غيّرها فورًا؛ لن يتمكن من الدخول بدون هذا الرمز.',
    footer: (app) => `وصلتك هذه الرسالة لأن التحقق بخطوتين مفعّل لحسابك في ${app}.`,
  },
};

/** Wording for confirming a new company owner's email address. */
const SIGNUP_COPY = {
  en: {
    subject: (code, app) => `${code} is your ${app} confirmation code`,
    preheader: (min) => `Confirm your email to create your company workspace. The code expires in ${min} minutes.`,
    title: 'Confirm your email',
    body: 'Welcome! Enter this code to confirm your email and open your company workspace:',
    ignore: "If you didn't create a Lumen account, ignore this email. Nothing is created until this code is entered.",
    footer: (app) => `You received this email because someone signed up for ${app} with this address.`,
  },
  ar: {
    subject: (code, app) => `${code} هو رمز تأكيد حسابك في ${app}`,
    preheader: (min) => `أكّد بريدك لإنشاء مساحة عمل شركتك. ينتهي الرمز خلال ${min} دقائق.`,
    title: 'تأكيد البريد الإلكتروني',
    body: 'أهلًا بك! أدخل هذا الرمز لتأكيد بريدك وفتح مساحة عمل شركتك:',
    ignore: 'إذا لم تنشئ حسابًا في لومين، تجاهل هذه الرسالة. لن يُنشأ أي شيء قبل إدخال هذا الرمز.',
    footer: (app) => `وصلتك هذه الرسالة لأن هناك من سجّل في ${app} بهذا البريد.`,
  },
};

export function otpEmail({ name, code, minutes, appName, lang = 'en', purpose = 'reset' }) {
  const base = COPY[lang] ?? COPY.en;
  const extra = purpose === 'login' ? LOGIN_COPY : purpose === 'signup' ? SIGNUP_COPY : null;
  const c = extra ? { ...base, ...(extra[lang] ?? extra.en) } : base;
  const rtl = lang === 'ar';
  const dir = rtl ? 'rtl' : 'ltr';
  const align = rtl ? 'right' : 'left';
  const app = esc(appName);
  const first = esc(String(name ?? '').split(' ')[0] || name);
  const digits = String(code).split('').map((d) => `<td style="padding:0 4px"><div style="width:44px;height:56px;line-height:56px;border-radius:12px;background:#eeeefc;border:1px solid #d9d9f7;color:${INK};font:700 28px/56px 'Segoe UI',Roboto,Helvetica,Arial,sans-serif;text-align:center">${d}</div></td>`).join('');

  const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.title)}</title></head>
<body style="margin:0;padding:0;background:#f4f5fa">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(c.preheader(minutes))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:32px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e7f0" dir="${dir}">
    <tr><td style="background:#14152b;background-image:linear-gradient(135deg,#1b1c3a 0%,#2b2a6b 60%,#1d4e57 100%);padding:28px 32px;text-align:${align}">
      <table role="presentation" cellpadding="0" cellspacing="0" dir="${dir}"><tr>
        <td style="width:40px;height:40px"><img src="cid:lumen-logo" width="40" height="40" alt="Lumen" style="display:block;width:40px;height:40px;border:0;border-radius:11px"></td>
        <td style="padding-${rtl ? 'right' : 'left'}:12px;color:#ffffff;font:800 18px 'Segoe UI',Roboto,Arial,sans-serif">${app}</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:32px 32px 8px;text-align:${align};font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK}">
      <h1 style="margin:0 0 16px;font-size:22px;font-weight:800">${esc(c.title)}</h1>
      <p style="margin:0 0 8px;font-size:15px;line-height:1.6">${c.hello(first)}</p>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#3b3e55">${esc(c.body)}</p>
    </td></tr>
    <tr><td align="center" style="padding:0 24px">
      <table role="presentation" cellpadding="0" cellspacing="0" dir="ltr"><tr>${digits}</tr></table>
    </td></tr>
    <tr><td style="padding:20px 32px 8px;text-align:center;font-family:'Segoe UI',Roboto,Arial,sans-serif">
      <span style="display:inline-block;padding:6px 12px;border-radius:999px;background:#fff7e6;color:#9a5b00;font-size:13px;font-weight:600">⏱ ${esc(c.expires(minutes))}</span>
    </td></tr>
    <tr><td style="padding:20px 32px 28px;text-align:${align};font-family:'Segoe UI',Roboto,Arial,sans-serif;font-size:13px;line-height:1.6;color:${MUTED}">
      <p style="margin:0 0 8px">${esc(c.ignore)}</p>
      <p style="margin:0">${esc(c.never)}</p>
    </td></tr>
    <tr><td style="border-top:1px solid #eceef5;padding:18px 32px;text-align:center;font-family:'Segoe UI',Roboto,Arial,sans-serif;font-size:12px;color:#9a9db0">
      ${esc(c.footer(appName))}<br>© ${new Date().getFullYear()} ${app}
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

  const text = [c.title, '', c.hello(name), '', c.body, '', `    ${code}`, '', c.expires(minutes), '', c.ignore, c.never, '', `— ${appName}`].join('\n');
  return { subject: c.subject(code, appName), html, text };
}

const BUDGET_COPY = {
  en: {
    subject: (state, name) => (state === 'over' ? `Over budget: ${name}` : `Budget warning: ${name}`),
    title: (state) => (state === 'over' ? 'A campaign is over budget' : 'A campaign is close to its budget'),
    hello: (n) => `Hi ${n},`,
    body: (state, name, pct) => (state === 'over'
      ? `“${name}” has spent more than its budget (${pct}% used).`
      : `“${name}” has used ${pct}% of its budget.`),
    budget: 'Budget', spent: 'Spent', left: 'Remaining',
    cta: 'Open the campaign budget',
    why: (app) => `You receive budget alerts because you manage campaigns in ${app}.`,
  },
  ar: {
    subject: (state, name) => (state === 'over' ? `تجاوز الميزانية: ${name}` : `تنبيه الميزانية: ${name}`),
    title: (state) => (state === 'over' ? 'حملة تجاوزت ميزانيتها' : 'حملة اقتربت من حد ميزانيتها'),
    hello: (n) => `مرحبًا ${n}،`,
    body: (state, name, pct) => (state === 'over'
      ? `الحملة «${name}» صرفت أكثر من ميزانيتها (استُخدم ${pct}%).`
      : `الحملة «${name}» استخدمت ${pct}% من ميزانيتها.`),
    budget: 'الميزانية', spent: 'المصروف', left: 'المتبقي',
    cta: 'افتح ميزانية الحملة',
    why: (app) => `وصلك هذا التنبيه لأنك تدير الحملات في ${app}.`,
  },
};

/** Budget threshold / overspend alert for managers. Same shell and brand as the OTP email. */
export function budgetAlertEmail({ name, campaign, state, utilization, budget, spent, remaining, currency = 'USD', link, appName, lang = 'en' }) {
  const c = BUDGET_COPY[lang] ?? BUDGET_COPY.en;
  const rtl = lang === 'ar';
  const dir = rtl ? 'rtl' : 'ltr';
  const align = rtl ? 'right' : 'left';
  const app = esc(appName);
  const first = esc(String(name ?? '').split(' ')[0] || name);
  const AR_SYMBOL = { EGP: 'ج.م', SAR: 'ر.س', AED: 'د.إ', KWD: 'د.ك', QAR: 'ر.ق' };
  const fmt = (n) => (rtl && AR_SYMBOL[currency]
    ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n)} ${AR_SYMBOL[currency]}`
    : new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n));
  const tone = state === 'over' ? { bg: '#fdecec', fg: '#b42318', bar: '#e5484d' } : { bg: '#fff7e6', fg: '#9a5b00', bar: '#f5a524' };
  const pct = Math.round(utilization);
  const cell = (label, value) => `<td style="padding:12px 10px;text-align:center;border:1px solid #eceef5;border-radius:10px"><div style="font-size:12px;color:${MUTED}">${esc(label)}</div><div style="font:700 17px 'Segoe UI',Roboto,Arial,sans-serif;color:${INK};margin-top:4px" dir="ltr">${esc(value)}</div></td>`;

  const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.title(state))}</title></head>
<body style="margin:0;padding:0;background:#f4f5fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:32px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e7f0" dir="${dir}">
    <tr><td style="background:#14152b;background-image:linear-gradient(135deg,#1b1c3a 0%,#2b2a6b 60%,#1d4e57 100%);padding:28px 32px;text-align:${align}">
      <table role="presentation" cellpadding="0" cellspacing="0" dir="${dir}"><tr>
        <td style="width:40px;height:40px"><img src="cid:lumen-logo" width="40" height="40" alt="Lumen" style="display:block;width:40px;height:40px;border:0;border-radius:11px"></td>
        <td style="padding-${rtl ? 'right' : 'left'}:12px;color:#ffffff;font:800 18px 'Segoe UI',Roboto,Arial,sans-serif">${app}</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:28px 32px 8px;text-align:${align};font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK}">
      <span style="display:inline-block;padding:5px 11px;border-radius:999px;background:${tone.bg};color:${tone.fg};font-size:12.5px;font-weight:700">${pct}%</span>
      <h1 style="margin:12px 0 14px;font-size:21px;font-weight:800">${esc(c.title(state))}</h1>
      <p style="margin:0 0 8px;font-size:15px;line-height:1.6">${c.hello(first)}</p>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#3b3e55">${esc(c.body(state, campaign, pct))}</p>
      <div style="height:8px;border-radius:999px;background:#eceef5;overflow:hidden;margin-bottom:18px"><div style="height:8px;width:${Math.min(100, pct)}%;background:${tone.bar}"></div></div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="6" dir="${dir}"><tr>${cell(c.budget, fmt(budget))}${cell(c.spent, fmt(spent))}${cell(c.left, fmt(remaining))}</tr></table>
    </td></tr>
    <tr><td align="center" style="padding:18px 32px 30px">
      <a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#5b5bd6;color:#ffffff;text-decoration:none;font:700 14px 'Segoe UI',Roboto,Arial,sans-serif">${esc(c.cta)}</a>
    </td></tr>
    <tr><td style="border-top:1px solid #eceef5;padding:18px 32px;text-align:center;font-family:'Segoe UI',Roboto,Arial,sans-serif;font-size:12px;color:#9a9db0">
      ${esc(c.why(appName))}<br>© ${new Date().getFullYear()} ${app}
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

  const text = [c.title(state), '', c.hello(name), '', c.body(state, campaign, pct), '', `${c.budget}: ${fmt(budget)}`, `${c.spent}: ${fmt(spent)}`, `${c.left}: ${fmt(remaining)}`, '', `${c.cta}: ${link}`, '', `— ${appName}`].join('\n');
  return { subject: c.subject(state, campaign), html, text };
}

const WEEKLY_COPY = {
  en: {
    subject: (app) => `Your weekly ${app} summary`,
    title: 'Your week in marketing',
    hello: (n) => `Hi ${n},`,
    intro: (from, to) => `Here is what happened between ${from} and ${to}.`,
    spent: 'Spent this week', vsPrev: (d) => (d === null ? 'no spending last week' : `${d >= 0 ? '+' : ''}${d}% vs last week`),
    active: 'Active campaigns', done: 'Tasks completed', overdue: 'Overdue tasks', created: 'New campaigns',
    top: 'Most spending', attention: 'Needs attention', none: 'Nothing needs attention right now.',
    advice: 'Recommendations for next week', aiNote: 'Written by the AI assistant from the figures above.',
    cta: 'Open the dashboard',
    why: (app) => `You receive this summary every Sunday because you manage ${app}. You can turn it off in Settings → Notifications.`,
  },
  ar: {
    subject: (app) => `ملخصك الأسبوعي من ${app}`,
    title: 'أسبوعك التسويقي',
    hello: (n) => `مرحبًا ${n}،`,
    intro: (from, to) => `هذا ما حدث بين ${from} و${to}.`,
    spent: 'المصروف هذا الأسبوع', vsPrev: (d) => (d === null ? 'لا مصروفات الأسبوع الماضي' : `${d >= 0 ? '+' : ''}${d}% عن الأسبوع الماضي`),
    active: 'حملات نشطة', done: 'مهام مكتملة', overdue: 'مهام متأخرة', created: 'حملات جديدة',
    top: 'الأعلى صرفًا', attention: 'تحتاج متابعة', none: 'لا توجد حملات تحتاج متابعة الآن.',
    advice: 'توصيات للأسبوع القادم', aiNote: 'كتبها المساعد الذكي من الأرقام السابقة.',
    cta: 'افتح لوحة التحكم',
    why: (app) => `يصلك هذا الملخص كل أحد لأنك تدير ${app}. يمكنك إيقافه من الإعدادات ← الإشعارات.`,
  },
};

/** Attention reasons come from insights.js in English; translate the known patterns for Arabic emails. */
const AR_REASONS = [
  [/^Over budget by (.+)$/, (m) => `تجاوز الميزانية بمبلغ ${m[1]}`],
  [/^(\d+)% of budget used$/, (m) => `استُخدم ${m[1]}% من الميزانية`],
  [/^Past end date but still active$/, () => 'انتهى موعدها وما زالت نشطة'],
  [/^Start date passed but not yet active$/, () => 'فات موعد بدئها ولم تبدأ بعد'],
  [/^Progress (\d+)% vs (\d+)% of timeline elapsed$/, (m) => `الإنجاز ${m[1]}% بينما مضى ${m[2]}% من المدة`],
  [/^Ends in (\d+) days at (\d+)% progress$/, (m) => `تنتهي خلال ${m[1]} أيام والإنجاز ${m[2]}%`],
  [/^(\d+) overdue tasks?$/, (m) => `مهام متأخرة: ${m[1]}`],
];
const reasonText = (r, lang) => {
  if (lang !== 'ar') return r;
  for (const [re, f] of AR_REASONS) { const m = re.exec(r); if (m) return f(m); }
  return r;
};

/** "- **Label** text" bullets from the AI → safe HTML list items. */
const adviceHtml = (text) => text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean)
  .map((l) => `<li style="margin:0 0 8px">${esc(l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`).join('');

/** Sunday summary for admins and managers: the week's figures, what needs attention and AI advice. */
export function weeklySummaryEmail({ name, facts, advice, link, appName, lang = 'en' }) {
  const c = WEEKLY_COPY[lang] ?? WEEKLY_COPY.en;
  const rtl = lang === 'ar';
  const dir = rtl ? 'rtl' : 'ltr';
  const align = rtl ? 'right' : 'left';
  const app = esc(appName);
  const first = esc(String(name ?? '').split(' ')[0] || name);
  const AR_SYMBOL = { EGP: 'ج.م', SAR: 'ر.س', AED: 'د.إ', KWD: 'د.ك', QAR: 'ر.ق' };
  const fmt = (n) => (rtl && AR_SYMBOL[facts.currency]
    ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n)} ${AR_SYMBOL[facts.currency]}`
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: facts.currency, maximumFractionDigits: 0 }).format(n));
  const day = (d) => new Intl.DateTimeFormat(rtl ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long' }).format(d);
  const delta = facts.spentPrev > 0 ? Math.round(((facts.spent - facts.spentPrev) / facts.spentPrev) * 100) : null;
  const F = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const cell = (label, value, sub = '') => `<td width="50%" style="padding:12px 10px;text-align:center;border:1px solid #eceef5;border-radius:10px;vertical-align:top"><div style="font-size:12px;color:${MUTED}">${esc(label)}</div><div style="font:700 19px ${F};color:${INK};margin-top:4px" dir="ltr">${esc(value)}</div>${sub ? `<div style="font-size:11.5px;color:${MUTED};margin-top:2px">${esc(sub)}</div>` : ''}</td>`;
  const h2 = (t) => `<h2 style="margin:22px 0 10px;font:800 15px ${F};color:${INK}">${esc(t)}</h2>`;
  const top = facts.topSpend.length
    ? `${h2(c.top)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}">${facts.topSpend.map((t) => `<tr><td style="padding:7px 0;border-bottom:1px solid #f0f1f6;font-size:14px;color:${INK}">${esc(t.campaign)}</td><td style="padding:7px 0;border-bottom:1px solid #f0f1f6;font-size:14px;font-weight:700;text-align:${rtl ? 'left' : 'right'}" dir="ltr">${esc(fmt(t.amount))}</td></tr>`).join('')}</table>`
    : '';
  const attention = `${h2(c.attention)}${facts.attention.length
    ? `<ul style="margin:0;padding-${rtl ? 'right' : 'left'}:18px;font-size:14px;line-height:1.55;color:#3b3e55">${facts.attention.map((a) => `<li style="margin:0 0 6px"><b style="color:${INK}">${esc(a.name)}</b> — ${esc(a.reasons.map((r) => reasonText(r, lang)).join(rtl ? '، ' : ', '))}</li>`).join('')}</ul>`
    : `<p style="margin:0;font-size:14px;color:${MUTED}">${esc(c.none)}</p>`}`;
  const adviceBlock = advice
    ? `${h2(c.advice)}<div style="background:#f5f5fe;border:1px solid #e3e3fa;border-radius:12px;padding:14px 16px"><ul style="margin:0;padding-${rtl ? 'right' : 'left'}:18px;font-size:14px;line-height:1.6;color:#2f3150">${adviceHtml(advice)}</ul><div style="margin-top:6px;font-size:11.5px;color:${MUTED}">✦ ${esc(c.aiNote)}</div></div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.title)}</title></head>
<body style="margin:0;padding:0;background:#f4f5fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:32px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e7f0" dir="${dir}">
    <tr><td style="background:#14152b;background-image:linear-gradient(135deg,#1b1c3a 0%,#2b2a6b 60%,#1d4e57 100%);padding:28px 32px;text-align:${align}">
      <table role="presentation" cellpadding="0" cellspacing="0" dir="${dir}"><tr>
        <td style="width:40px;height:40px"><img src="cid:lumen-logo" width="40" height="40" alt="Lumen" style="display:block;width:40px;height:40px;border:0;border-radius:11px"></td>
        <td style="padding-${rtl ? 'right' : 'left'}:12px;color:#ffffff;font:800 18px ${F}">${app}</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:28px 32px 8px;text-align:${align};font-family:${F};color:${INK}">
      <h1 style="margin:0 0 12px;font-size:22px;font-weight:800">${esc(c.title)}</h1>
      <p style="margin:0 0 6px;font-size:15px;line-height:1.6">${c.hello(first)}</p>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#3b3e55">${esc(c.intro(day(facts.from), day(facts.to)))}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="6" dir="${dir}">
        <tr>${cell(c.spent, fmt(facts.spent), c.vsPrev(delta))}${cell(c.active, String(facts.activeCampaigns), `${c.created}: ${facts.newCampaigns}`)}</tr>
        <tr>${cell(c.done, String(facts.tasksCompleted))}${cell(c.overdue, String(facts.overdueTasks))}</tr>
      </table>
      ${top}
      ${attention}
      ${adviceBlock}
    </td></tr>
    <tr><td align="center" style="padding:22px 32px 30px">
      <a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#5b5bd6;color:#ffffff;text-decoration:none;font:700 14px ${F}">${esc(c.cta)}</a>
    </td></tr>
    <tr><td style="border-top:1px solid #eceef5;padding:18px 32px;text-align:center;font-family:${F};font-size:12px;color:#9a9db0">
      ${esc(c.why(appName))}<br>© ${new Date().getFullYear()} ${app}
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

  const text = [
    c.title, '', c.hello(name), c.intro(day(facts.from), day(facts.to)), '',
    `${c.spent}: ${fmt(facts.spent)} (${c.vsPrev(delta)})`, `${c.active}: ${facts.activeCampaigns}`, `${c.done}: ${facts.tasksCompleted}`, `${c.overdue}: ${facts.overdueTasks}`, '',
    c.attention + ':', ...(facts.attention.length ? facts.attention.map((a) => `- ${a.name}: ${a.reasons.map((r) => reasonText(r, lang)).join(', ')}`) : [c.none]),
    ...(advice ? ['', c.advice + ':', advice.replace(/\*\*/g, '')] : []),
    '', `${c.cta}: ${link}`, '', `— ${appName}`,
  ].join('\n');
  return { subject: c.subject(appName), html, text };
}

const INVITE_COPY = {
  en: {
    subject: (company) => `You're invited to join ${company} on Lumen`,
    title: (company) => `Join ${company}`,
    body: (inviter, company, role) => `${inviter} invited you to join ${company} on Lumen as ${role}. Choose a username and password to get started — no approval needed.`,
    roles: { ADMIN: 'an administrator', MANAGER: 'a manager', EMPLOYEE: 'an employee' },
    cta: 'Accept the invitation',
    expires: 'This invitation works once and expires in 7 days.',
    ignore: "If you weren't expecting this, you can ignore this email.",
  },
  ar: {
    subject: (company) => `دعوة للانضمام إلى ${company} على لومين`,
    title: (company) => `انضم إلى ${company}`,
    body: (inviter, company, role) => `دعاك ${inviter} للانضمام إلى ${company} على لومين ${role}. اختر اسم مستخدم وكلمة مرور وابدأ مباشرة، بدون انتظار موافقة.`,
    roles: { ADMIN: 'بصفة مسؤول', MANAGER: 'بصفة مدير', EMPLOYEE: 'بصفة موظف' },
    cta: 'قبول الدعوة',
    expires: 'تعمل هذه الدعوة مرة واحدة وتنتهي خلال 7 أيام.',
    ignore: 'إذا لم تكن تتوقع هذه الدعوة، يمكنك تجاهل الرسالة.',
  },
};

/** Invitation to join a company workspace. */
export function inviteEmail({ company, inviter, role, link, lang = 'ar' }) {
  const c = INVITE_COPY[lang] ?? INVITE_COPY.en;
  const rtl = lang === 'ar';
  const dir = rtl ? 'rtl' : 'ltr';
  const align = rtl ? 'right' : 'left';
  const F = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const roleText = c.roles[role] ?? role;
  const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.title(company))}</title></head>
<body style="margin:0;padding:0;background:#f4f5fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:32px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e7f0" dir="${dir}">
    <tr><td style="background:#14152b;background-image:linear-gradient(135deg,#1b1c3a 0%,#2b2a6b 60%,#1d4e57 100%);padding:28px 32px;text-align:${align}">
      <table role="presentation" cellpadding="0" cellspacing="0" dir="${dir}"><tr>
        <td style="width:40px;height:40px"><img src="cid:lumen-logo" width="40" height="40" alt="Lumen" style="display:block;width:40px;height:40px;border:0;border-radius:11px"></td>
        <td style="padding-${rtl ? 'right' : 'left'}:12px;color:#ffffff;font:800 18px ${F}">Lumen</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:30px 32px 8px;text-align:${align};font-family:${F};color:${INK}">
      <h1 style="margin:0 0 14px;font-size:22px;font-weight:800">${esc(c.title(company))}</h1>
      <p style="margin:0 0 22px;font-size:15px;line-height:1.7;color:#3b3e55">${esc(c.body(inviter, company, roleText))}</p>
    </td></tr>
    <tr><td align="center" style="padding:4px 32px 10px">
      <a href="${esc(link)}" style="display:inline-block;padding:13px 26px;border-radius:12px;background:#5b5bd6;color:#ffffff;text-decoration:none;font:700 15px ${F}">${esc(c.cta)}</a>
    </td></tr>
    <tr><td style="padding:14px 32px 26px;text-align:center;font-family:${F};font-size:13px;line-height:1.6;color:${MUTED}">
      ${esc(c.expires)}<br>${esc(c.ignore)}
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
  const text = [c.title(company), '', c.body(inviter, company, roleText), '', `${c.cta}: ${link}`, '', c.expires, c.ignore].join('\n');
  return { subject: c.subject(company), html, text };
}

const EXISTS_COPY = {
  en: {
    subject: (app) => `You already have a ${app} account`,
    title: 'You already have an account',
    body: 'Someone (probably you) tried to create a new company on Lumen with this email address. This email already has an account, so nothing new was created.',
    signin: 'Sign in', reset: 'Forgot your password?',
    hint: 'To create a separate company, sign up with a different email address.',
    ignore: "If it wasn't you, you can ignore this email: your account is unchanged.",
  },
  ar: {
    subject: (app) => `لديك حساب بالفعل في ${app}`,
    title: 'لديك حساب بالفعل',
    body: 'حاول شخص ما (غالبًا أنت) إنشاء شركة جديدة على لومين بهذا البريد. هذا البريد مسجّل بالفعل، لذلك لم يُنشأ أي حساب جديد.',
    signin: 'تسجيل الدخول', reset: 'نسيت كلمة المرور؟',
    hint: 'لإنشاء شركة منفصلة، سجّل ببريد إلكتروني مختلف.',
    ignore: 'إذا لم تكن أنت، تجاهل هذه الرسالة: حسابك لم يتغير.',
  },
};

/** Sent instead of a sign-up code when the email already has an account (the screen can't say so). */
export function accountExistsEmail({ name, loginLink, resetLink, lang = 'ar' }) {
  const c = EXISTS_COPY[lang] ?? EXISTS_COPY.en;
  const rtl = lang === 'ar';
  const dir = rtl ? 'rtl' : 'ltr';
  const align = rtl ? 'right' : 'left';
  const F = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const first = esc(String(name ?? '').split(' ')[0] || name);
  const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.title)}</title></head>
<body style="margin:0;padding:0;background:#f4f5fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:32px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e7f0" dir="${dir}">
    <tr><td style="background:#14152b;background-image:linear-gradient(135deg,#1b1c3a 0%,#2b2a6b 60%,#1d4e57 100%);padding:28px 32px;text-align:${align}">
      <table role="presentation" cellpadding="0" cellspacing="0" dir="${dir}"><tr>
        <td style="width:40px;height:40px"><img src="cid:lumen-logo" width="40" height="40" alt="Lumen" style="display:block;width:40px;height:40px;border:0;border-radius:11px"></td>
        <td style="padding-${rtl ? 'right' : 'left'}:12px;color:#ffffff;font:800 18px ${F}">Lumen</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:30px 32px 8px;text-align:${align};font-family:${F};color:${INK}">
      <h1 style="margin:0 0 14px;font-size:22px;font-weight:800">${esc(c.title)}</h1>
      ${first ? `<p style="margin:0 0 8px;font-size:15px">${rtl ? 'مرحبًا' : 'Hi'} ${first}${rtl ? '،' : ','}</p>` : ''}
      <p style="margin:0 0 10px;font-size:15px;line-height:1.7;color:#3b3e55">${esc(c.body)}</p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:${MUTED}">${esc(c.hint)}</p>
    </td></tr>
    <tr><td align="center" style="padding:0 32px 8px">
      <a href="${esc(loginLink)}" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#5b5bd6;color:#ffffff;text-decoration:none;font:700 14px ${F}">${esc(c.signin)}</a>
      &nbsp;
      <a href="${esc(resetLink)}" style="display:inline-block;padding:12px 18px;border-radius:12px;color:#5b5bd6;text-decoration:none;font:700 14px ${F}">${esc(c.reset)}</a>
    </td></tr>
    <tr><td style="padding:16px 32px 26px;text-align:center;font-family:${F};font-size:13px;line-height:1.6;color:${MUTED}">${esc(c.ignore)}</td></tr>
  </table>
</td></tr></table>
</body></html>`;
  const text = [c.title, '', c.body, c.hint, '', `${c.signin}: ${loginLink}`, `${c.reset}: ${resetLink}`, '', c.ignore].join('\n');
  return { subject: c.subject('Lumen'), html, text };
}
