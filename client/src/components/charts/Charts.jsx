import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { useTheme } from '../../context/ThemeContext';
import { number, money, humanize } from '../../lib/format';
import { EmptyState } from '../ui';
import { BarChart3 } from 'lucide-react';
import { t as $t } from '../../i18n';
import { tx } from '../../i18n';


/*
 * Series colours in a fixed order, checked for contrast and for colour-blind readers on both
 * surfaces. Dark uses the same hues, one step lighter.
 */
const PALETTE = {
  light: ['#008a7c', '#c9861a', '#4a72c4', '#b8503a', '#8f5fb0', '#6f8f1c'],
  dark: ['#1a9e94', '#c08420', '#5b86d6', '#c9654c', '#9d72c4', '#80982f'],
};

export function useChartTheme() {
  const { resolved } = useTheme();
  const dark = resolved === 'dark';
  return {
    palette: PALETTE[dark ? 'dark' : 'light'],
    grid: dark ? '#2b3331' : '#eceeed',
    axis: dark ? '#8b9792' : '#64716b',
    surface: dark ? '#1b201f' : '#ffffff',
  };
}

// Axis numbers carry no currency sign; the tooltip and the card title say it.
const fmt = (format) => (v) => (format === 'pct' ? `${v}%` : number(v, { compact: true }));

function ChartTooltip({ active, payload, label, format, labelFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="card shadow-pop px-3 py-2.5 text-[12.5px] min-w-[150px]">
      <div className="font-semibold text-ink mb-1.5">{labelFormatter ? labelFormatter(label) : label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-2 text-ink-2"><span className="size-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />{tx(humanize(p.name))}</span>
          <span className="font-semibold text-ink tabular-nums">{format === 'money' ? money(p.value) : number(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5 text-[12px] text-ink-2">
          <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />{tx(i.label)}
          {i.value != null && <b className="text-ink tabular-nums ms-0.5">{i.value}</b>}
        </span>
      ))}
    </div>
  );
}

const axisProps = (t) => ({ tick: { fill: t.axis, fontSize: 11.5 }, axisLine: false, tickLine: false });
const noData = (h) => <div style={{ height: h }} className="grid place-items-center"><EmptyState icon={BarChart3} title={$t("No data yet")} description={$t("Data will appear here once it is recorded.")} compact /></div>;

/** Line/area over time. series: [{key,label}] */
export function TrendChart({ data, xKey, series, height = 260, format, xFormatter, area = true }) {
  const t = useChartTheme();
  if (!data?.length || data.every((d) => series.every((s) => !d[s.key]))) return noData(height);
  const C = area ? AreaChart : LineChart;
  return (
    <>
      <ResponsiveContainer width="100%" height={height}>
        <C data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={t.palette[i]} stopOpacity={0.12} />
                <stop offset="100%" stopColor={t.palette[i]} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke={t.grid} vertical={false} />
          <XAxis dataKey={xKey} {...axisProps(t)} tickFormatter={xFormatter} minTickGap={16} />
          <YAxis {...axisProps(t)} tickFormatter={fmt(format)} allowDecimals={false} width={60} />
          <Tooltip content={<ChartTooltip format={format} labelFormatter={xFormatter} />} cursor={{ stroke: t.axis, strokeDasharray: '3 3' }} />
          {series.map((s, i) =>
            area ? (
              <Area key={s.key} animationDuration={450} type="monotone" dataKey={s.key} name={s.label} stroke={t.palette[i]} strokeWidth={2} fill={`url(#g-${s.key})`} dot={false} activeDot={{ r: 4.5, stroke: t.surface, strokeWidth: 2 }} />
            ) : (
              <Line key={s.key} animationDuration={450} type="monotone" dataKey={s.key} name={s.label} stroke={t.palette[i]} strokeWidth={2} dot={false} activeDot={{ r: 4.5, stroke: t.surface, strokeWidth: 2 }} />
            ),
          )}
        </C>
      </ResponsiveContainer>
      {series.length > 1 && <Legend items={series.map((s, i) => ({ label: s.label, color: t.palette[i] }))} />}
    </>
  );
}

/** Grouped bars. series: [{key,label}] */
export function BarsChart({ data, xKey, series, height = 260, format, layout = 'horizontal', xFormatter }) {
  const t = useChartTheme();
  if (!data?.length) return noData(height);
  const vertical = layout === 'vertical';
  return (
    <>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout={layout} margin={{ top: 8, right: 8, left: vertical ? 8 : -8, bottom: 0 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid stroke={t.grid} vertical={vertical} horizontal={!vertical} />
          {vertical ? (
            <>
              <XAxis type="number" {...axisProps(t)} tickFormatter={fmt(format)} allowDecimals={false} />
              <YAxis type="category" dataKey={xKey} {...axisProps(t)} width={120} tickFormatter={(v) => (String(v).length > 18 ? `${String(v).slice(0, 17)}…` : v)} />
            </>
          ) : (
            <>
              <XAxis dataKey={xKey} {...axisProps(t)} tickFormatter={xFormatter ?? ((v) => (String(v).length > 12 ? `${String(v).slice(0, 11)}…` : v))} interval={xFormatter ? 'preserveStartEnd' : 0} minTickGap={12} />
              <YAxis {...axisProps(t)} tickFormatter={fmt(format)} allowDecimals={false} width={60} />
            </>
          )}
          <Tooltip content={<ChartTooltip format={format} labelFormatter={xFormatter} />} cursor={{ fill: t.grid, opacity: 0.5 }} />
          {series.map((s, i) => (
            <Bar key={s.key} animationDuration={450} dataKey={s.key} name={s.label} fill={s.color ?? t.palette[i]} radius={vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={28} />
          ))}
        </BarChart>
      </ResponsiveContainer>
      {series.length > 1 && <Legend items={series.map((s, i) => ({ label: s.label, color: s.color ?? t.palette[i] }))} />}
    </>
  );
}

/** Donut with legend (identity never by colour alone). data: [{name, value, color?}] */
export function DonutChart({ data, height = 220, centerLabel, centerValue, colors }) {
  const t = useChartTheme();
  const rows = (data ?? []).filter((d) => d.value > 0);
  if (!rows.length) return noData(height);
  const total = rows.reduce((s, d) => s + d.value, 0);
  const colorOf = (d, i) => d.color ?? colors?.[d.key] ?? t.palette[i % t.palette.length];
  return (
    // Side by side only when the card itself is wide enough (container query), not the screen.
    <div className="@container">
    <div className="flex flex-col @sm:flex-row items-center gap-4">
      <div className="relative shrink-0" style={{ width: height, height }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie animationDuration={450} data={rows} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke={t.surface} strokeWidth={2} cornerRadius={4}>
              {rows.map((d, i) => <Cell key={d.name} fill={colorOf(d, i)} />)}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 grid place-items-center pointer-events-none text-center">
          <div>
            <div className="text-[22px] font-extrabold text-ink tabular-nums leading-none">{centerValue ?? number(total)}</div>
            <div className="text-[11.5px] text-ink-3 mt-1">{centerLabel}</div>
          </div>
        </div>
      </div>
      <div className="flex-1 min-w-0 w-full space-y-2">
        {rows.map((d, i) => (
          <div key={d.name} className="flex items-center gap-2 text-[13px]">
            <span className="size-2.5 rounded-[3px] shrink-0" style={{ background: colorOf(d, i) }} />
            <span className="text-ink-2 flex-1 truncate">{humanize(d.name)}</span>
            <span className="font-semibold text-ink tabular-nums">{number(d.value)}</span>
            <span className="text-ink-3 tabular-nums w-10 text-end">{Math.round((d.value / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
    </div>
  );
}
