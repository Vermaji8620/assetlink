"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ShieldCheck, TrendingDown, Landmark } from "@/components/icons";
import { Logo } from "@/components/layout/PageHeader";
import { ThemeMenuButton } from "@/components/ui/ThemeToggle";
import { AssetSkyline, BlueprintGrid } from "@/components/brand/AssetSkyline";
import { useStore } from "@/context/AppStore";
import { GOV_ID } from "@/data/seed";
import { latestPosted, totals, valueOverTime } from "@/lib/analytics";
import { fmtCompact, fmtUSD, monthLabel } from "@/utils/format";

/** Split-screen authentication layout with a product preview on the right. */
export function AuthSplit({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] bg-surface">
      <div className="flex flex-col px-6 sm:px-10 lg:px-16 py-8">
        <div className="flex items-center justify-between"><Link href="/sign-in" className="w-fit"><Logo animated /></Link><ThemeMenuButton /></div>
        <div className="flex-1 flex items-center">
          <div className={(wide ? "w-full max-w-[520px] py-10" : "w-full max-w-[400px] py-10") + " animate-slideUp"}>{children}</div>
        </div>
        <p className="text-[12px] text-ink-400">© 2026 AssetLink, Inc. · Columbus, Ohio · Privacy · Terms</p>
      </div>
      <div className="hidden lg:flex relative overflow-hidden auth-atmosphere items-center justify-center px-12 pt-8 pb-64">
        <div aria-hidden className="al-aurora pointer-events-none absolute -top-40 -right-32 h-[520px] w-[520px] rounded-full bg-brand-400/30" />
        <div aria-hidden className="al-aurora pointer-events-none absolute -bottom-48 -left-24 h-[460px] w-[460px] rounded-full bg-sky-300/30" style={{ animationDelay: "-8s" }} />
        <BlueprintGrid />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0"><AssetSkyline className="w-full h-auto" /></div>
        <ProductPreview />
      </div>
    </div>
  );
}

function ProductPreview() {
  const { state } = useStore();
  const d = state.orgs[GOV_ID];
  const asOf = latestPosted(d);
  const t = totals(d.assets, asOf);
  const series = valueOverTime(d.assets, asOf);
  const max = Math.max(...series.map((x) => x.gross));
  const run = d.runs[d.runs.length - 1];
  const bridge = d.assessments.filter((a) => a.assetId === "AST-2024-002").slice(-1)[0];
  return (
    <div className="relative z-10 w-full max-w-[560px]" aria-hidden>
      <div className="mb-8">
        <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink-900">Capital asset accounting,<br />built for the public sector.</h2>
        <p className="mt-3 text-[14.5px] text-ink-500 max-w-md">One register for every asset, depreciation that reconciles, GASB 34 modified-approach infrastructure, and disclosures ready for your auditors.</p>
        <div className="mt-4 flex items-center gap-2 text-[12.5px] text-ink-500"><ShieldCheck className="h-4 w-4 text-brand-500" /> Supports GASB 34 and FASB ASC 360 reporting workflows</div>
      </div>
      {/* Mini dashboard */}
      <div className="relative rounded-2xl border border-line bg-surface/90 backdrop-blur shadow-pop p-5 animate-slideUp">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[12px] text-ink-500">{d.org.name} · as of {monthLabel(asOf)}</div>
            <div className="text-[14px] font-semibold">Capital Asset Value Over Time</div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-50 border border-success-600/20 px-2 py-0.5 text-[12px] font-medium text-success-700"><span className="h-1.5 w-1.5 rounded-full bg-success-600 animate-pulse" />Live</span>
        </div>
        <div className="mt-4 flex h-32 items-end gap-2">
          {series.map((x, i) => (
            <div key={x.period} className="flex-1 flex items-end gap-px h-full">
              <div className="al-grow flex-1 rounded-t-[4px] bg-brand-500" style={{ height: `${(x.gross / max) * 100}%`, animationDelay: `${0.35 + i * 0.05}s` }} />
              <div className="al-grow flex-1 rounded-t-[4px] bg-sky-300" style={{ height: `${(x.nbv / max) * 100}%`, animationDelay: `${0.4 + i * 0.05}s` }} />
            </div>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {[["Gross cost", fmtCompact(t.gross)], ["Net book value", fmtCompact(t.nbv)], ["Assets", String(t.count)]].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-canvas px-3 py-2.5">
              <div className="text-[12px] text-ink-500">{l}</div>
              <div className="text-[15px] font-semibold tabular">{v}</div>
            </div>
          ))}
        </div>
      </div>
      {/* Floating cards — used sparingly */}
      <div className="al-float absolute -left-10 top-[60%] rounded-xl border border-line bg-surface/95 backdrop-blur shadow-pop px-4 py-3 w-56">
        <div className="flex items-center gap-2 text-[12px] text-ink-500"><TrendingDown className="h-3.5 w-3.5 text-brand-500" /> {run ? monthLabel(run.periodEnd) : ""} depreciation</div>
        <div className="mt-1 text-[17px] font-semibold tabular">{run ? fmtUSD(run.amount) : "—"}</div>
        <div className="text-[12px] text-success-700">Posted · {run?.assetCount ?? 0} assets</div>
      </div>
      <div className="al-float-delay absolute right-6 -bottom-[92px] rounded-xl border border-line bg-surface/95 backdrop-blur shadow-pop px-4 py-3 w-60">
        <div className="flex items-center gap-2 text-[12px] text-ink-500"><Landmark className="h-3.5 w-3.5 text-brand-500" /> Riverside Bridge</div>
        <div className="mt-1 flex items-baseline gap-2"><span className="text-[17px] font-semibold tabular">{bridge?.score ?? "—"}</span><span className="text-[12px] text-ink-500">assessed · target 70</span></div>
        <div className="mt-2 h-1.5 rounded-full bg-canvas"><div className="h-full rounded-full bg-brand-500" style={{ width: `${bridge?.score ?? 0}%` }} /></div>
      </div>
    </div>
  );
}

export function PasswordRules({ value }: { value: string }) {
  const rules = [
    { ok: value.length >= 8, label: "At least 8 characters" },
    { ok: /[A-Z]/.test(value), label: "One uppercase letter" },
    { ok: /[0-9]/.test(value), label: "One number" },
    { ok: /[^A-Za-z0-9]/.test(value), label: "One symbol" },
  ];
  return (
    <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]" aria-label="Password requirements">
      {rules.map((r) => (
        <li key={r.label} className={r.ok ? "text-success-700" : "text-ink-500"}>
          <span aria-hidden>{r.ok ? "✓" : "○"}</span> {r.label}<span className="sr-only">{r.ok ? " (met)" : " (not met)"}</span>
        </li>
      ))}
    </ul>
  );
}
