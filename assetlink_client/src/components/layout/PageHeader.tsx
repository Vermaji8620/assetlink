import type { ReactNode } from "react";
import { cn } from "@/utils/format";
import { AnimatedNumber } from "@/components/motion";
import { Sparkline } from "@/components/charts";
import { AssetSkyline, BlueprintGrid, type SceneKey } from "@/components/brand/AssetSkyline";

export function PageHeader({ title, description, actions, meta, className, scene }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode; className?: string; scene?: SceneKey }) {
  if (scene) {
    return (
      <div className={cn("card welcome-atmosphere relative mb-6 overflow-hidden", className)}>
        <BlueprintGrid className="opacity-80" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden md:block w-[50%] max-w-[600px] [mask-image:linear-gradient(to_right,transparent,black_28%)]">
          <AssetSkyline scene={scene} align="xMaxYMax" className="h-full w-full" />
        </div>
        <div className="relative px-5 py-6 sm:px-7 sm:py-7 md:pr-[42%]">
          <h1 className="text-[24px] font-semibold leading-8 tracking-[-0.015em]">{title}</h1>
          {description && <p className="text-[14px] text-ink-500 mt-1.5 max-w-2xl">{description}</p>}
          {meta && <div className="mt-2.5 flex flex-wrap items-center gap-2">{meta}</div>}
          {actions && <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-4 mb-6", className)}>
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-7">{title}</h1>
        {description && <p className="text-[14px] text-ink-500 mt-1 max-w-2xl">{description}</p>}
        {meta && <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, sub, icon, tone = "blue", className, count, trend }: {
  label: string; value?: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: "blue" | "sky" | "green" | "amber" | "red" | "neutral"; className?: string;
  /** Animated count-up: numeric value plus formatter. */
  count?: { value: number; format: (n: number) => string };
  /** Optional sparkline series. */
  trend?: number[];
}) {
  const t = { blue: "bg-brand-50 text-brand-600", sky: "bg-sky-100 text-brand-700", green: "bg-success-50 text-success-700", amber: "bg-warning-50 text-warning-700", red: "bg-danger-50 text-danger-700", neutral: "bg-canvas text-ink-500" }[tone];
  return (
    <div className={cn("card al-lift relative overflow-hidden p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="text-[13px] font-medium text-ink-500">{label}</div>
        {icon && <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", t)} aria-hidden>{icon}</div>}
      </div>
      <div className="mt-2 text-[23px] font-semibold tracking-tight tabular text-ink-900">{count ? <AnimatedNumber value={count.value} format={count.format} /> : value}</div>
      {sub && <div className="mt-1 text-[12.5px] text-ink-500">{sub}</div>}
      {trend && trend.length > 1 && <div className="-mx-1 mt-2"><Sparkline values={trend} height={34} /></div>}
    </div>
  );
}

/**
 * AssetLink mark: an "A" whose crossbar is a chain link — assets, connected.
 * `animated` draws the strokes in on mount (sign-in, onboarding).
 */
export function LogoMark({ size = 32, animated = false, className }: { size?: number; animated?: boolean; className?: string }) {
  const gid = `al-g-${size}-${animated ? "a" : "s"}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="AssetLink" className={cn(animated && "al-logo-anim", className)}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4C7DFF" /><stop offset="1" stopColor="#1C3BB8" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${gid})`} />
      <path d="M2 9.5C6 6 12 4.8 16 4.8" stroke="#fff" strokeOpacity=".18" strokeWidth="6" strokeLinecap="round" fill="none" />
      <path className="al-logo-leg" d="M8.6 24.2 16 7.6l7.4 16.6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
      <rect className="al-logo-link" x="10.2" y="15.6" width="11.6" height="5.4" rx="2.7" fill="none" stroke="#9FD0FF" strokeWidth="2.2" pathLength={1} />
      <circle className="al-logo-dot" cx="16" cy="7.6" r="1.7" fill="#9FD0FF" />
    </svg>
  );
}

export function Logo({ compact, animated }: { compact?: boolean; animated?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark animated={animated} />
      {!compact && (
        <span className="text-[17px] font-semibold tracking-[-0.02em] text-ink-900">
          Asset<span className="text-brand-600">Link</span>
        </span>
      )}
    </span>
  );
}
