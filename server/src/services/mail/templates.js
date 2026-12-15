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

export function otpEmail({ name, code, minutes, appName, lang = 'en', purpose = 'reset' }) {
  const base = COPY[lang] ?? COPY.en;
  const c = purpose === 'login' ? { ...base, ...(LOGIN_COPY[lang] ?? LOGIN_COPY.en) } : base;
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
