import { Link } from 'react-router-dom';
import { BarChart3, Sparkles, ShieldCheck, ArrowLeft } from 'lucide-react';
import { t as $t } from '../../i18n';
import { LanguageSwitch } from '../../context/LanguageContext';

/** Split-screen auth layout: brand story on one side, form on the other. Mirrors in RTL. */
export function AuthShell({ title, subtitle, children, wide }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr] bg-bg">
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-sidebar p-12 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_10%,rgba(99,102,241,0.35),transparent_50%),radial-gradient(ellipse_at_80%_90%,rgba(20,184,166,0.25),transparent_50%)]" />
        <div className="absolute inset-0 opacity-[0.07] bg-[linear-gradient(rgba(255,255,255,.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.6)_1px,transparent_1px)] bg-[size:44px_44px]" />
        <Link to="/welcome" className="relative flex items-center gap-3 w-fit">
          <img src="/favicon.svg" alt="" className="size-10" />
          <div><div className="font-extrabold text-lg tracking-tight">{$t('Lumen')}</div><div className="text-[12px] text-sidebar-text">{$t('Marketing Operating System')}</div></div>
        </Link>
        <div className="relative max-w-md">
          <h2 className="text-[34px] font-extrabold leading-[1.25] tracking-tight">{$t('Every campaign, budget and insight — in one calm workspace.')}</h2>
          <p className="mt-4 text-sidebar-text text-[15px]">{$t('Plan, execute and report on marketing from A to Z, with an AI assistant that knows your real numbers.')}</p>
          <div className="mt-8 space-y-3">
            {[[BarChart3, 'Live dashboards built from your own data'], [Sparkles, 'AI assistant scoped to your permissions'], [ShieldCheck, 'Role-based access for teams and clients']].map(([I, label]) => (
              <div key={label} className="flex items-center gap-3 text-[14px]"><span className="grid place-items-center size-8 rounded-lg bg-white/10"><I className="size-4 text-indigo-200" /></span>{$t(label)}</div>
            ))}
          </div>
        </div>
        <div className="relative text-[12px] text-sidebar-text">© {new Date().getFullYear()} {$t('Lumen Marketing')}</div>
      </div>
      <div className="flex flex-col min-h-screen">
        <div className="flex items-center justify-between gap-2 p-4 sm:p-6">
          <Link to="/welcome" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-3 hover:text-ink"><ArrowLeft className="size-4" />{$t('Home')}</Link>
          <LanguageSwitch />
        </div>
        <div className="flex-1 flex items-center justify-center px-5 pb-10 sm:px-10">
          <div className={`w-full ${wide ? 'max-w-[480px]' : 'max-w-[400px]'} animate-pop`}>
            <Link to="/welcome" className="lg:hidden flex items-center gap-2 mb-8 w-fit"><img src="/favicon.svg" alt="" className="size-9" /><span className="font-extrabold text-lg">{$t('Lumen')}</span></Link>
            <h1 className="text-[26px] font-extrabold tracking-tight">{title}</h1>
            {subtitle && <p className="text-ink-2 mt-1">{subtitle}</p>}
            <div className="mt-8">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
