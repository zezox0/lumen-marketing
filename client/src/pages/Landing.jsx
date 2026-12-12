import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Megaphone, Sparkles, Wallet, FileBarChart, ShieldCheck, Plug, Menu as MenuIcon, X, ArrowRight, Check, ChevronDown, Moon, Sun, LayoutDashboard, CalendarDays, Users2, ListChecks, Globe2 } from 'lucide-react';
import clsx from 'clsx';
import { t as $t } from '../i18n';
import { LanguageSwitch } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui';

const FEATURES = [
  [Megaphone, 'Campaign workspace', 'Every campaign gets a dedicated workspace: budget, team, audiences, content, tasks, timeline and performance.'],
  [Sparkles, 'AI marketing assistant', 'Ask questions about your real data, draft copy and plans. It only sees what you are allowed to see.'],
  [Wallet, 'Budgets that add up', 'Expenses roll up automatically into budget, spend and utilisation, with warnings before you overspend.'],
  [FileBarChart, 'Reports in one click', 'Interactive reports with PDF, Excel and CSV export — and approved reports shared with clients.'],
  [Users2, 'Teams & permissions', 'Roles and granular permissions decide exactly who sees and changes what.'],
  [Plug, 'Official integrations', 'Connect Google Ads, Meta and WhatsApp Business through their official APIs.'],
];
const STEPS = [
  ['Plan', 'Create campaigns, set objectives, budgets and audiences.', LayoutDashboard],
  ['Execute', 'Assign the team, schedule content and track tasks on a board.', ListChecks],
  ['Measure', 'Follow spend and performance, clearly labelled by data source.', FileBarChart],
  ['Improve', 'Use AI insights and reports to decide what to do next.', Sparkles],
];
const SECURITY = ['Encrypted sessions, CSRF protection and rate limiting', 'Every permission is enforced on the server', 'Full audit log of every change', 'Clients only ever see what you share with them'];
const FAQ = [
  ['Who can create an account?', 'Anyone can request one. An administrator reviews and approves each request before the account can sign in, and decides its role and permissions.'],
  ['Is my data used to train AI?', 'The assistant runs on your own provider key, only receives data you are allowed to see, and cannot change anything.'],
  ['Can clients log in?', 'Yes — clients get a separate portal with their own campaigns, approved content and reports only.'],
  ['Does it work in Arabic?', 'Yes. Switch between English and Arabic at any time; the whole layout mirrors for right-to-left.'],
];
const FACTS = [['10', 'Report types'], ['3', 'Report formats'], ['4', 'Official integrations'], ['2', 'Languages']];

/** Illustrative product preview built from the design system (no real data). */
function ProductPreview() {
  const bars = [38, 52, 44, 66, 58, 74, 69, 88, 80, 95, 86, 100];
  return (
    <div className="relative" aria-hidden="true">
      <div className="absolute -inset-6 rounded-[32px] bg-gradient-to-br from-indigo-500/25 via-violet-500/10 to-teal-500/25 blur-2xl" />
      <div className="relative card shadow-modal overflow-hidden">
        <div className="flex items-center gap-1.5 px-4 h-9 border-b border-line bg-surface-2">
          <span className="size-2.5 rounded-full bg-rose-400" /><span className="size-2.5 rounded-full bg-amber-400" /><span className="size-2.5 rounded-full bg-emerald-400" />
          <span className="ms-3 text-[11px] text-ink-3">{$t('Dashboard')}</span>
        </div>
        <div className="p-4 grid gap-3">
          <div className="grid grid-cols-3 gap-3">
            {[[Megaphone, 'Active campaigns', 'bg-brand-soft text-brand-ink'], [Wallet, 'Total budget', 'bg-accent-soft text-accent'], [CalendarDays, 'Upcoming deadlines', 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300']].map(([I, l, c]) => (
              <div key={l} className="rounded-xl border border-line p-3">
                <span className={clsx('grid place-items-center size-7 rounded-lg', c)}><I className="size-3.5" /></span>
                <div className="mt-2 text-[10.5px] text-ink-3 truncate">{$t(l)}</div>
                <div className="mt-1 h-3 w-2/3 rounded bg-surface-3" />
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-line p-3">
            <div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-ink-2">{$t('Campaign performance')}</span><span className="h-2 w-12 rounded bg-surface-3" /></div>
            <div className="mt-3 flex items-end gap-1.5 h-24">
              {bars.map((h, i) => <span key={i} className="flex-1 rounded-t-[4px] bg-gradient-to-t from-indigo-500 to-violet-400" style={{ height: `${h}%`, opacity: 0.45 + i * 0.045 }} />)}
            </div>
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div className="rounded-xl border border-line p-3 space-y-2">
              {[78, 54, 91].map((w, i) => <div key={i} className="flex items-center gap-2"><span className="h-2 w-16 rounded bg-surface-3" /><span className="flex-1 h-1.5 rounded-full bg-surface-3 overflow-hidden"><span className="block h-full rounded-full bg-accent" style={{ width: `${w}%` }} /></span></div>)}
            </div>
            <div className="rounded-xl bg-gradient-to-br from-indigo-600 to-teal-600 text-white p-3 w-36">
              <Sparkles className="size-4" />
              <div className="mt-2 text-[11px] font-semibold leading-snug">{$t('AI insights')}</div>
              <div className="mt-2 space-y-1"><span className="block h-1.5 rounded bg-white/40" /><span className="block h-1.5 w-4/5 rounded bg-white/30" /><span className="block h-1.5 w-3/5 rounded bg-white/25" /></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const { resolved, setTheme } = useTheme();
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(0);
  const nav = [['#features', 'Features'], ['#how', 'How it works'], ['#security', 'Security'], ['#faq', 'FAQ']];
  const home = user ? (user.role === 'CLIENT' ? '/portal' : '/') : null;

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="sticky top-0 z-40 bg-bg/80 backdrop-blur-xl border-b border-line">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
          <Link to="/welcome" className="flex items-center gap-2.5 shrink-0"><img src="/favicon.svg" alt="" className="size-8" /><span className="font-extrabold text-[17px] tracking-tight">{$t('Lumen')}</span></Link>
          <nav className="hidden md:flex items-center gap-1 ms-4" aria-label={$t('Main')}>
            {nav.map(([h, l]) => <a key={h} href={h} className="px-3 h-9 inline-flex items-center rounded-lg text-[13.5px] font-medium text-ink-2 hover:text-ink hover:bg-surface-3">{$t(l)}</a>)}
          </nav>
          <div className="ms-auto flex items-center gap-1">
            <span className="hidden sm:block"><LanguageSwitch /></span>
            <button onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark', { persist: !!user })} className="grid place-items-center size-9 rounded-xl text-ink-2 hover:bg-surface-3" aria-label={$t('Toggle theme')}>{resolved === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}</button>
            {home ? <Link to={home} className="hidden sm:block"><Button size="sm" icon={LayoutDashboard}>{$t('Open dashboard')}</Button></Link> : (
              <>
                <Link to="/login" className="hidden sm:block"><Button size="sm" variant="ghost">{$t('Sign in')}</Button></Link>
                <Link to="/register" className="hidden sm:block"><Button size="sm">{$t('Create account')}</Button></Link>
              </>
            )}
            <button className="md:hidden grid place-items-center size-9 rounded-xl text-ink-2 hover:bg-surface-3" onClick={() => setMenu(!menu)} aria-label={$t(menu ? 'Close menu' : 'Open menu')} aria-expanded={menu}>{menu ? <X className="size-5" /> : <MenuIcon className="size-5" />}</button>
          </div>
        </div>
        {menu && (
          <div className="md:hidden border-t border-line bg-surface px-4 py-3 space-y-1 animate-fade">
            {nav.map(([h, l]) => <a key={h} href={h} onClick={() => setMenu(false)} className="block px-3 py-2.5 rounded-lg text-[14px] font-medium text-ink-2 hover:bg-surface-3">{$t(l)}</a>)}
            <div className="pt-2 grid grid-cols-2 gap-2">
              {home ? <Link to={home} className="col-span-2"><Button className="w-full">{$t('Open dashboard')}</Button></Link> : (
                <>
                  <Link to="/login"><Button variant="secondary" className="w-full">{$t('Sign in')}</Button></Link>
                  <Link to="/register"><Button className="w-full">{$t('Create account')}</Button></Link>
                </>
              )}
            </div>
            <LanguageSwitch className="w-full justify-center mt-1" />
          </div>
        )}
      </header>

      <main>
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_15%_0%,rgba(99,102,241,0.16),transparent_55%),radial-gradient(ellipse_at_90%_30%,rgba(20,184,166,0.12),transparent_50%)]" />
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-16 md:pt-20 md:pb-24 grid gap-12 lg:grid-cols-2 lg:items-center">
            <div>
              <span className="inline-flex items-center gap-2 h-7 px-3 rounded-full bg-brand-soft text-brand-ink text-[12px] font-semibold"><Sparkles className="size-3.5" />{$t('The marketing operating system for modern teams')}</span>
              <h1 className="mt-5 text-[34px] sm:text-[44px] lg:text-[52px] font-extrabold tracking-tight leading-[1.1] rtl:leading-[1.35]">{$t('Every campaign, budget and insight — in one calm workspace.')}</h1>
              <p className="mt-5 text-[16px] sm:text-[17px] text-ink-2 max-w-xl leading-relaxed">{$t('Plan campaigns, manage clients and budgets, and get answers from an AI assistant that knows your real numbers — all in one calm, secure workspace.')}</p>
              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                {home ? <Link to={home}><Button size="lg" iconRight={ArrowRight} className="w-full sm:w-auto">{$t('Open dashboard')}</Button></Link> : (
                  <>
                    <Link to="/register"><Button size="lg" iconRight={ArrowRight} className="w-full sm:w-auto">{$t('Request an account')}</Button></Link>
                    <Link to="/login"><Button size="lg" variant="secondary" className="w-full sm:w-auto">{$t('I already have an account')}</Button></Link>
                  </>
                )}
              </div>
              <dl className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-4">
                {FACTS.map(([n, l]) => <div key={l}><dt className="text-[26px] font-extrabold tracking-tight">{n}</dt><dd className="text-[12.5px] text-ink-3">{$t(l)}</dd></div>)}
              </dl>
            </div>
            <ProductPreview />
          </div>
        </section>

        <section id="features" className="scroll-mt-20 border-t border-line bg-surface/50">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24">
            <div className="max-w-2xl">
              <div className="eyebrow text-brand">{$t('Features')}</div>
              <h2 className="mt-2 text-[28px] sm:text-[34px] font-extrabold tracking-tight">{$t('Everything your marketing team needs')}</h2>
              <p className="mt-3 text-ink-2 text-[15.5px]">{$t('From the first brief to the final report — one place for the whole campaign lifecycle.')}</p>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(([I, title, body]) => (
                <div key={title} className="card p-6 hover:shadow-pop hover:-translate-y-0.5 transition-all">
                  <span className="grid place-items-center size-11 rounded-xl bg-gradient-to-br from-brand-soft to-accent-soft text-brand-ink border border-line"><I className="size-5" /></span>
                  <h3 className="mt-4 font-bold text-[16px]">{$t(title)}</h3>
                  <p className="mt-1.5 text-[14px] text-ink-2 leading-relaxed">{$t(body)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-20 border-t border-line">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24">
            <div className="eyebrow text-brand">{$t('How it works')}</div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([title, body, I], i) => (
                <div key={title} className="relative rounded-2xl border border-line p-6 bg-surface">
                  <div className="flex items-center justify-between"><span className="text-[13px] font-bold text-brand">0{i + 1}</span><I className="size-5 text-ink-3" /></div>
                  <h3 className="mt-6 text-[20px] font-extrabold tracking-tight">{$t(title)}</h3>
                  <p className="mt-2 text-[14px] text-ink-2">{$t(body)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="security" className="scroll-mt-20 border-t border-line bg-sidebar text-white relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_80%_0%,rgba(99,102,241,0.3),transparent_55%)]" />
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-16 md:py-24 grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <ShieldCheck className="size-10 text-teal-300" />
              <h2 className="mt-4 text-[28px] sm:text-[34px] font-extrabold tracking-tight">{$t('Built secure from day one')}</h2>
              <p className="mt-3 text-sidebar-text text-[15.5px] max-w-lg">{$t('Role-based access for teams and clients')}</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {SECURITY.map((s) => <li key={s} className="flex gap-3 rounded-2xl bg-white/[0.06] border border-white/10 p-4 text-[14px]"><Check className="size-5 text-teal-300 shrink-0" />{$t(s)}</li>)}
            </ul>
          </div>
        </section>

        <section id="faq" className="scroll-mt-20 border-t border-line">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 md:py-24">
            <h2 className="text-[28px] sm:text-[34px] font-extrabold tracking-tight text-center">{$t('Frequently asked questions')}</h2>
            <div className="mt-8 space-y-3">
              {FAQ.map(([q, a], i) => (
                <div key={q} className="card overflow-hidden">
                  <button className="w-full flex items-center justify-between gap-4 px-5 py-4 text-start font-semibold text-[15px]" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}>
                    {$t(q)}<ChevronDown className={clsx('size-5 text-ink-3 shrink-0 transition-transform', open === i && 'rotate-180')} />
                  </button>
                  {open === i && <p className="px-5 pb-5 text-[14px] text-ink-2 leading-relaxed animate-fade">{$t(a)}</p>}
                </div>
              ))}
            </div>
          </div>
        </section>

        {!home && (
          <section className="border-t border-line">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-600 p-8 sm:p-12 text-white flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                <div><h2 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight">{$t('Ready to bring your marketing together?')}</h2><p className="mt-2 text-white/80">{$t('Request an account in under a minute.')}</p></div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Link to="/register"><button className="h-11 px-5 rounded-xl bg-white text-indigo-700 font-semibold w-full sm:w-auto hover:bg-white/90 transition">{$t('Create account')}</button></Link>
                  <Link to="/login"><button className="h-11 px-5 rounded-xl border border-white/40 text-white font-semibold w-full sm:w-auto hover:bg-white/10 transition">{$t('Sign in')}</button></Link>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-line">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-ink-3">
          <div className="flex items-center gap-2"><img src="/favicon.svg" alt="" className="size-6" /><span>© {new Date().getFullYear()} {$t('Lumen Marketing')}. {$t('All rights reserved.')}</span></div>
          <div className="flex items-center gap-1"><Globe2 className="size-4" /><LanguageSwitch /></div>
        </div>
      </footer>
    </div>
  );
}
