"use client";

import { useId, type ReactNode } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { useReduceAppMotion } from "@/components/motion";
import { useTheme } from "@/context/Theme";
import { fmtCompact, fmtUSD, shortMonth } from "@/utils/format";

/** Theme-aware chart palette: royal blue primary, sky secondary, neutral support; ramps tuned per theme. */
export function useChartColors() {
  const { resolved } = useTheme();
  return resolved === "dark"
    ? { primary: "#6F95FF", secondary: "#7EBEFC", neutral: "#7C86A3", grid: "#232A3D", axis: "#9AA3BD", cursor: "rgba(111,149,255,0.08)", warn: "#ECAA40", text: "#EEF1F8",
        ramp: ["#A9C1FF", "#6F95FF", "#4A70F0", "#2F4FB8", "#7EBEFC", "#7C86A3"] }
    : { primary: "#2F5EF0", secondary: "#8EC3F5", neutral: "#A9AFC2", grid: "#EEF0F5", axis: "#666E88", cursor: "rgba(47,94,240,0.06)", warn: "#A86400", text: "#151A2D",
        ramp: ["#1A39B3", "#2F5EF0", "#5A85FA", "#8EAEFF", "#8EC3F5", "#A9AFC2"] };
}
/** @deprecated use useChartColors() — kept for static consumers. */
export const CHART = { ramp: ["#1A39B3", "#2F5EF0", "#5A85FA", "#8EAEFF", "#8EC3F5", "#A9AFC2"] };

type C = ReturnType<typeof useChartColors>;
const axis = (c: C) => ({ stroke: c.grid, tick: { fill: c.axis, fontSize: 12 }, tickLine: false, axisLine: false }) as const;
const legend = (c: C) => ({ fontSize: 12.5, color: c.axis, paddingTop: 8 });
const ANIM = { animationDuration: 900, animationEasing: "ease-out" as const };

interface TipEntry { dataKey?: unknown; name?: unknown; value?: unknown; color?: string }
interface TipProps { active?: boolean; payload?: ReadonlyArray<TipEntry>; label?: unknown; labelFormatter?: (l: string) => string; valueFormatter?: (v: number) => ReactNode }

function ChartTooltip({ active, payload, label, labelFormatter, valueFormatter = (v) => fmtUSD(v, true) }: TipProps) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => Number(p.value) !== 0 || payload.length === 1);
  return (
    <div className="rounded-xl border border-line bg-surface/95 px-3 py-2 shadow-pop backdrop-blur text-[12.5px]">
      {label !== undefined && <div className="font-semibold text-ink-900 mb-1">{labelFormatter ? labelFormatter(String(label)) : String(label)}</div>}
      {rows.map((p) => (
        <div key={String(p.dataKey ?? p.name)} className="flex items-center gap-2 text-ink-700">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />
          <span>{String(p.name)}</span>
          <span className="ml-auto pl-4 font-semibold tabular text-ink-900">{valueFormatter(Number(p.value))}</span>
        </div>
      ))}
    </div>
  );
}

export function ValueOverTimeChart({ data, height = 280 }: { data: { period: string; gross: number; nbv: number }[]; height?: number }) {
  const c = useChartColors();
  const animation = { ...ANIM, isAnimationActive: !useReduceAppMotion() };
  const id = useId().replace(/:/g, "");
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`g1${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.primary} stopOpacity={0.28} /><stop offset="100%" stopColor={c.primary} stopOpacity={0} /></linearGradient>
          <linearGradient id={`g2${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.secondary} stopOpacity={0.3} /><stop offset="100%" stopColor={c.secondary} stopOpacity={0} /></linearGradient>
        </defs>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="period" tickFormatter={shortMonth} {...axis(c)} minTickGap={16} />
        <YAxis tickFormatter={(v) => fmtCompact(v)} {...axis(c)} width={64} domain={["auto", "auto"]} />
        <Tooltip content={<ChartTooltip labelFormatter={shortMonth} />} cursor={{ stroke: c.primary, strokeOpacity: 0.25, strokeDasharray: "4 4" }} />
        <Legend wrapperStyle={legend(c)} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: c.axis }}>{v}</span>} />
        <Area type="monotone" dataKey="gross" name="Gross capital assets" stroke={c.primary} strokeWidth={2.25} fill={`url(#g1${id})`} activeDot={{ r: 4, strokeWidth: 0 }} {...animation} />
        <Area type="monotone" dataKey="nbv" name="Net book value" stroke={c.secondary} strokeWidth={2.25} fill={`url(#g2${id})`} activeDot={{ r: 4, strokeWidth: 0 }} {...animation} animationBegin={150} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function DonutChart({ data, height = 240, centerLabel, centerValue }: { data: { name: string; value: number }[]; height?: number; centerLabel?: string; centerValue?: string }) {
  const c = useChartColors();
  const animation = { ...ANIM, isAnimationActive: !useReduceAppMotion() };
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-full max-w-[260px]" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="66%" outerRadius="92%" paddingAngle={1.8} cornerRadius={4} stroke="none" {...animation}>
              {data.map((_, i) => <Cell key={i} fill={c.ramp[i % c.ramp.length]} />)}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        {centerValue && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <div><div className="text-[12px] text-ink-500">{centerLabel}</div><div className="text-[18px] font-semibold tabular text-ink-900">{centerValue}</div></div>
          </div>
        )}
      </div>
      <ul className="w-full grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2 gap-x-5 gap-y-2">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center gap-2 text-[13px]">
            <span className="h-2.5 w-2.5 rounded-[3px] shrink-0" style={{ background: c.ramp[i % c.ramp.length] }} aria-hidden />
            <span className="text-ink-700 truncate">{d.name}</span>
            <span className="ml-auto tabular text-ink-900 font-semibold">{total ? ((d.value / total) * 100).toFixed(1) : "0.0"}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MonthlyBarChart({ data, height = 260 }: { data: { period: string; posted: number; projected: number }[]; height?: number }) {
  const c = useChartColors();
  const animation = { ...ANIM, isAnimationActive: !useReduceAppMotion() };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="period" tickFormatter={shortMonth} {...axis(c)} minTickGap={6} />
        <YAxis tickFormatter={(v) => fmtCompact(v)} {...axis(c)} width={56} />
        <Tooltip content={<ChartTooltip labelFormatter={shortMonth} />} cursor={{ fill: c.cursor }} />
        <Legend wrapperStyle={legend(c)} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: c.axis }}>{v}</span>} />
        <Bar dataKey="posted" name="Posted" stackId="a" fill={c.primary} radius={[5, 5, 0, 0]} {...animation} />
        <Bar dataKey="projected" name="Projected (open period)" stackId="a" fill={c.secondary} radius={[5, 5, 0, 0]} {...animation} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function HBarChart({ data, height = 260 }: { data: { name: string; gross: number; nbv: number }[]; height?: number }) {
  const c = useChartColors();
  const animation = { ...ANIM, isAnimationActive: !useReduceAppMotion() };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }} barCategoryGap="26%">
        <CartesianGrid stroke={c.grid} horizontal={false} />
        <XAxis type="number" tickFormatter={(v) => fmtCompact(v)} {...axis(c)} />
        <YAxis type="category" dataKey="name" {...axis(c)} width={128} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: c.cursor }} />
        <Legend wrapperStyle={legend(c)} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: c.axis }}>{v}</span>} />
        <Bar dataKey="gross" name="Gross cost" fill={c.primary} radius={[0, 5, 5, 0]} {...animation} />
        <Bar dataKey="nbv" name="Net book value" fill={c.secondary} radius={[0, 5, 5, 0]} {...animation} animationBegin={120} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function NbvLineChart({ data, height = 240, xKey = "label" }: { data: Record<string, number | string>[]; height?: number; xKey?: string }) {
  const c = useChartColors();
  const animation = { ...ANIM, isAnimationActive: !useReduceAppMotion() };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey={xKey} {...axis(c)} minTickGap={8} />
        <YAxis tickFormatter={(v) => fmtCompact(v)} {...axis(c)} width={60} />
        <Tooltip content={<ChartTooltip />} />
        <Legend wrapperStyle={legend(c)} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: c.axis }}>{v}</span>} />
        <Line type="monotone" dataKey="ending" name="Net book value" stroke={c.primary} strokeWidth={2.5} dot={{ r: 2.5, fill: c.primary }} {...animation} />
        <Line type="monotone" dataKey="accumulated" name="Accumulated depreciation" stroke={c.neutral} strokeWidth={2} strokeDasharray="4 4" dot={false} {...animation} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function ConditionChart({ data, target, height = 240 }: { data: { date: string; score: number }[]; target?: number; height?: number }) {
  const c = useChartColors();
  const animation = { ...ANIM, isAnimationActive: !useReduceAppMotion() };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 12, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="date" {...axis(c)} tickFormatter={(d: string) => d.slice(0, 7)} />
        <YAxis domain={[40, 100]} {...axis(c)} width={36} />
        <Tooltip content={<ChartTooltip labelFormatter={(l) => `Assessed ${l}`} valueFormatter={(v) => `${v} / 100`} />} />
        {target !== undefined && <ReferenceLine y={target} stroke={c.warn} strokeDasharray="5 4" label={{ value: `Target ${target}`, position: "insideTopRight", fill: c.warn, fontSize: 12 }} />}
        <Line type="monotone" dataKey="score" name="Assessed condition" stroke={c.primary} strokeWidth={2.5} dot={{ r: 4, fill: "var(--chart-dot-bg, #fff)", stroke: c.primary, strokeWidth: 2 }} {...animation} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Financial comparison: two series side by side per category (e.g., actual vs. estimated preservation). */
export function ComparisonBars({ data, aLabel, bLabel, height = 240 }: { data: { name: string; a: number; b: number }[]; aLabel: string; bLabel: string; height?: number }) {
  const c = useChartColors();
  const animation = { ...ANIM, isAnimationActive: !useReduceAppMotion() };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="30%">
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="name" {...axis(c)} />
        <YAxis tickFormatter={(v) => fmtCompact(v)} {...axis(c)} width={56} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: c.cursor }} />
        <Legend wrapperStyle={legend(c)} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: c.axis }}>{v}</span>} />
        <Bar dataKey="a" name={aLabel} fill={c.primary} radius={[5, 5, 0, 0]} {...animation} />
        <Bar dataKey="b" name={bLabel} fill={c.neutral} radius={[5, 5, 0, 0]} {...animation} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Small inline trend line for KPI cards. */
export function Sparkline({ values, height = 36 }: { values: number[]; height?: number }) {
  const c = useChartColors();
  const animation = { ...ANIM, isAnimationActive: !useReduceAppMotion() };
  const id = useId().replace(/:/g, "");
  const data = values.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
        <defs><linearGradient id={`sp${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.primary} stopOpacity={0.3} /><stop offset="100%" stopColor={c.primary} stopOpacity={0} /></linearGradient></defs>
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Area type="monotone" dataKey="v" stroke={c.primary} strokeWidth={1.75} fill={`url(#sp${id})`} {...animation} dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
