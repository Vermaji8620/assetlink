"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowRight, Building2, Calculator, ClipboardCheck, Download, FileBarChart, FileText, HandCoins, Landmark, Layers, Plus,
  ShieldCheck, TrendingDown, Upload, Wallet, Activity,
} from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { useReporting } from "@/hooks/useMetrics";
import { byCategory, byDepartment, depreciationByMonth, fyLabel, availableFiscalYears, valueOverTime } from "@/lib/analytics";
import { Button, Card, CardHeader, Select } from "@/components/ui";
import { StatCard } from "@/components/layout/PageHeader";
import { DonutChart, HBarChart, MonthlyBarChart, ValueOverTimeChart } from "@/components/charts";
import { ReviewBadge, useToast } from "@/components/feedback";
import { ImportAssetsModal } from "@/features/assets/ImportAssetsModal";
import { Reveal, Stagger } from "@/components/motion";
import { AssetSkyline, BlueprintGrid } from "@/components/brand/AssetSkyline";
import { buildPdf, savePdf } from "@/utils/export";
import { cn, fmtCompact, fmtDate, fmtNum, fmtRelative, fmtUSD, monthLabel } from "@/utils/format";

export function DashboardPage() {
  const { data, user, org, can, actions, fiscalYear } = useApp();
  const r = useReporting();
  const router = useRouter();
  const toast = useToast();
  const [importOpen, setImportOpen] = useState(false);

  const series = useMemo(() => valueOverTime(data.assets, r.asOf), [data.assets, r.asOf]);
  const cats = useMemo(() => byCategory(data.assets, r.asOf).filter((c) => c.gross > 0), [data.assets, r.asOf]);
  const depts = useMemo(() => byDepartment(data.assets, r.asOf, org.departments), [data.assets, r.asOf, org.departments]);
  const monthly = useMemo(() => depreciationByMonth(data, fiscalYear), [data, fiscalYear]);
  const flaggedAssets = data.registerAsOf ? data.assets.filter((asset) => asset.impairmentFlag) : [];
  const openItems = data.compliance.filter((c) => c.status === "Requires Attention" || c.status === "Pending Review");
  const disposedInPeriod = data.assets.filter(a => a.disposal && a.disposal.date >= r.start && a.disposal.date <= r.asOf).length;
  const grantsInTerm = data.grants.filter(g => g.startDate <= r.asOf && g.endDate >= r.asOf && g.status !== "Pending").length;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const fyDep = monthly.reduce((s, m) => s + m.posted, 0);

  const complianceGroups = [
    { label: "Missing asset documentation", cat: ["Supporting documentation"], icon: FileText },
    { label: "Pending depreciation review", cat: ["Depreciation configuration", "Missing useful-life information"], icon: Calculator },
    { label: "Grant restriction reviews", cat: ["Grant-funded asset restrictions"], icon: HandCoins },
    { label: "Infrastructure condition assessments", cat: ["Infrastructure condition assessments"], icon: Landmark },
    { label: "Impairment indicators", cat: ["Impairment review indicators"], icon: AlertTriangle },
  ].map((g) => ({ ...g, count: openItems.filter((c) => g.cat.includes(c.category)).length + (g.cat.includes("Impairment review indicators") ? flaggedAssets.length : 0) }));

  const exportOverview = () => {
    const doc = buildPdf({
      org: `${org.name} — ${org.department}`, title: "Capital Asset Overview", subtitle: `${r.fyLabel} · As of ${fmtDate(r.asOf)} · ${org.framework}`, generatedBy: `${user.firstName} ${user.lastName}`,
      sections: [
        { heading: "Key figures", keyValues: [["Total capital assets", fmtUSD(r.totals.gross, true)], ["Net book value", fmtUSD(r.totals.nbv, true)], ["Accumulated depreciation", fmtUSD(r.totals.accumulated, true)], ["Registered assets", fmtNum(r.totals.count)], ["Grant-funded assets", fmtNum(r.totals.grantFunded)], ["Current items requiring review", fmtNum(openItems.length + flaggedAssets.length)]] },
        { heading: "By category", table: { head: ["Category", "Assets", "Gross cost", "Accumulated depreciation", "Net book value"], body: cats.map((c) => [c.category, c.count, fmtUSD(c.gross, true), fmtUSD(c.accumulated, true), fmtUSD(c.nbv, true)]), foot: ["Total", r.totals.count, fmtUSD(r.totals.gross, true), fmtUSD(r.totals.accumulated, true), fmtUSD(r.totals.nbv, true)] } },
        { heading: "By department", table: { head: ["Department", "Assets", "Gross cost", "Net book value"], body: depts.map((d) => [d.department, d.count, fmtUSD(d.gross, true), fmtUSD(d.nbv, true)]) } },
        { heading: "Monthly depreciation", table: { head: ["Period", "Posted", "Projected"], body: monthly.map((m) => [monthLabel(m.period), fmtUSD(m.posted, true), fmtUSD(m.projected, true)]) } },
        { paragraphs: ["Figures are derived from the capital asset register and posted depreciation. Unaudited."] },
      ],
    });
    savePdf(doc, `AssetLink_Overview_${org.shortName}_FY${fiscalYear}.pdf`);
    actions.logExport("Report", `Exported Capital Asset Overview (${r.fyLabel}) as PDF`);
    toast.success("Overview exported", "PDF downloaded to your device.");
  };

  const quick = [
    { label: "Register Asset", icon: Plus, onClick: () => router.push("/assets/new"), perm: can("asset:write") },
    { label: "Import Assets", icon: Upload, onClick: () => setImportOpen(true), perm: can("asset:write") },
    { label: "Run Depreciation", icon: Calculator, onClick: () => router.push("/depreciation?run=1"), perm: can("depreciation:run") },
    { label: "Generate Financial Report", icon: FileBarChart, onClick: () => router.push("/reports?report=capital-note"), perm: can("report:generate") },
    { label: "Review Compliance", icon: ClipboardCheck, onClick: () => router.push("/compliance"), perm: true },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <section className="card welcome-atmosphere relative overflow-hidden px-5 pt-6 pb-36 sm:px-7 sm:pt-7 sm:pb-44">
        <BlueprintGrid className="opacity-70" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-1"><AssetSkyline className="w-full h-[150px] sm:h-[200px]" /></div>
        <div aria-hidden className="al-aurora pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-brand-400/25" />
        <div aria-hidden className="al-aurora pointer-events-none absolute right-40 -bottom-40 h-64 w-64 rounded-full bg-sky-300/20" style={{ animationDelay: "-6s" }} />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="flex items-center gap-2"><span className="inline-flex items-center gap-1.5 rounded-full border border-success-600/20 bg-success-50 px-2 py-0.5 text-[12px] font-medium text-success-700"><span className="h-1.5 w-1.5 rounded-full bg-success-600 animate-pulse" />Up to date</span><span className="text-[12.5px] text-ink-500">{org.name} · {org.framework}</span></div>
            <h1 className="mt-3 text-[24px] font-semibold tracking-[-0.02em]">{greeting}, {user.firstName}!</h1>
            <p className="mt-1 text-[14.5px] text-ink-500">Here&apos;s an overview of your organization&apos;s capital assets and financial compliance.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-[132px]">
              <Select aria-label="Fiscal year" className="rounded-full" value={fiscalYear} onChange={(e) => actions.setFiscalYear(Number(e.target.value))}>
                {availableFiscalYears(data).map((y) => <option key={y} value={y}>{fyLabel(y, org.fiscalYearStartMonth)}</option>)}
              </Select>
            </div>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportOverview}>Export Overview</Button>
            {can("asset:write") && <Button icon={<Plus className="h-4 w-4" />} href="/assets/new">Add Asset</Button>}
          </div>
        </div>
        <p className="relative mt-4 text-[12.5px] text-ink-500">Balances as of {fmtDate(r.asOf)}. Open period: {monthLabel(r.open)}.</p>
      </section>

      {/* KPIs */}
      <Stagger as="section" label="Key financial metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-4" gap={0.07}>
        <Reveal className="h-full"><StatCard className="h-full" label="Total Capital Assets" count={{ value: r.totals.gross, format: (n) => fmtUSD(n) }} sub="Gross cost on the books" icon={<Wallet className="h-4 w-4" />} trend={series.map((x) => x.gross)} /></Reveal>
        <Reveal className="h-full"><StatCard className="h-full" label="Net Book Value" count={{ value: r.totals.nbv, format: (n) => fmtUSD(n) }} sub={`${((r.totals.nbv / (r.totals.gross || 1)) * 100).toFixed(1)}% of gross cost`} icon={<Layers className="h-4 w-4" />} tone="sky" trend={series.map((x) => x.nbv)} /></Reveal>
        <Reveal className="h-full"><StatCard className="h-full" label="Accumulated Depreciation" count={{ value: r.totals.accumulated, format: (n) => fmtUSD(n) }} sub={`${fmtUSD(fyDep)} expensed in ${r.fyLabel}`} icon={<TrendingDown className="h-4 w-4" />} tone="neutral" trend={series.map((x) => x.accumulated)} /></Reveal>
        <Reveal className="h-full"><StatCard className="h-full" label="Registered Assets" count={{ value: r.totals.count, format: (n) => fmtNum(Math.round(n)) }} sub={`${disposedInPeriod} disposed in ${r.fyLabel}`} icon={<Building2 className="h-4 w-4" />} trend={series.map((x) => x.count)} /></Reveal>
        <Reveal className="h-full"><StatCard className="h-full" label="Grant-Funded Assets" count={{ value: r.totals.grantFunded, format: (n) => fmtNum(Math.round(n)) }} sub={`${grantsInTerm} grants in term as of cutoff`} icon={<HandCoins className="h-4 w-4" />} tone="sky" /></Reveal>
        <Reveal className="h-full"><StatCard className="h-full" label="Current Items Requiring Review" count={{ value: openItems.length + flaggedAssets.length, format: (n) => fmtNum(Math.round(n)) }} sub={`${openItems.filter((c) => c.status === "Requires Attention").length} require attention`} icon={<ShieldCheck className="h-4 w-4" />} tone={openItems.length || flaggedAssets.length ? "amber" : "green"} /></Reveal>
      </Stagger>

      <Stagger className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Reveal className="h-full xl:col-span-2"><Card className="h-full">
          <CardHeader title="Capital Asset Value Over Time" description={`Gross cost vs. net book value · 12 months ending ${monthLabel(r.asOf)}`} actions={<Link href="/reports?report=capital-summary" className="text-[13px] font-medium text-brand-600 hover:underline">Report</Link>} />
          <div className="px-3 pb-4 pt-2"><ValueOverTimeChart data={series} /></div>
        </Card></Reveal>
        <Reveal className="h-full"><Card className="h-full">
          <CardHeader title="Asset Distribution by Category" description="Share of gross cost" />
          <div className="px-5 pb-5 pt-3"><DonutChart data={cats.map((c) => ({ name: c.category, value: c.gross }))} centerLabel="Gross cost" centerValue={fmtCompact(r.totals.gross)} height={200} /></div>
        </Card></Reveal>
      </Stagger>

      <Stagger className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Reveal className="h-full"><Card className="h-full">
          <CardHeader title="Depreciation Trends" description={`Monthly depreciation expense · ${r.fyLabel}`} actions={<Link href="/depreciation/schedules" className="text-[13px] font-medium text-brand-600 hover:underline">Schedules</Link>} />
          <div className="px-3 pb-4 pt-2"><MonthlyBarChart data={monthly} /></div>
        </Card></Reveal>
        <Reveal className="h-full"><Card className="h-full">
          <CardHeader title="Assets by Department" description="Gross cost and net book value" actions={<Link href="/reports?report=by-department" className="text-[13px] font-medium text-brand-600 hover:underline">Report</Link>} />
          <div className="px-3 pb-4 pt-2"><HBarChart data={depts.slice(0, 6).map((d) => ({ name: d.department, gross: d.gross, nbv: d.nbv }))} height={Math.max(220, Math.min(depts.length, 6) * 46)} /></div>
        </Card></Reveal>
      </Stagger>

      <Stagger className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Reveal className="h-full"><Card className="h-full">
          <CardHeader title="Compliance Overview" description="Current open review items across the workspace" actions={<Link href="/compliance" className="text-[13px] font-medium text-brand-600 hover:underline">View all</Link>} />
          <ul className="px-5 pb-5 pt-3 space-y-1">
            {complianceGroups.map((g) => (
              <li key={g.label}>
                <Link href="/compliance" className="flex items-center gap-3 rounded-lg px-2 py-2.5 -mx-2 hover:bg-canvas">
                  <span className={cn("grid h-8 w-8 place-items-center rounded-lg", g.count ? "bg-warning-50 text-warning-700" : "bg-success-50 text-success-700")}><g.icon className="h-4 w-4" /></span>
                  <span className="flex-1 text-[13.5px] text-ink-700">{g.label}</span>
                  <span className={cn("text-[13px] font-semibold tabular", g.count ? "text-warning-700" : "text-success-700")}>{g.count ? `${g.count} open` : "Clear"}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="px-5 pb-5">
            {openItems.slice(0, 2).map((c) => (
              <div key={c.id} className="mt-2 flex items-start justify-between gap-3 rounded-xl border border-line p-3">
                <div className="min-w-0"><div className="text-[13px] font-medium text-ink-900 line-clamp-1">{c.title}</div><div className="text-[12px] text-ink-500">Due {fmtDate(c.dueDate)}</div></div>
                <ReviewBadge status={c.status} />
              </div>
            ))}
          </div>
        </Card></Reveal>
        <Reveal className="h-full"><Card className="h-full">
          <CardHeader title="Recent Activity" description="Latest changes across the workspace" actions={<Link href="/audit" className="text-[13px] font-medium text-brand-600 hover:underline">Audit trail</Link>} />
          <ul className="px-5 pb-5 pt-3">
            {data.audit.filter((a) => a.action !== "Signed In").slice(0, 6).map((a, i, arr) => (
              <li key={a.id} className="relative flex gap-3 pb-4">
                {i < arr.length - 1 && <span className="absolute left-[15px] top-8 bottom-0 w-px bg-line" aria-hidden />}
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600"><Activity className="h-3.5 w-3.5" /></span>
                <div className="min-w-0">
                  <div className="text-[13px] text-ink-900 line-clamp-2">{a.description}</div>
                  <div className="text-[12px] text-ink-500">{a.user} · {fmtRelative(a.timestamp)}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card></Reveal>
        <Reveal className="h-full"><Card className="h-full">
          <CardHeader title="Quick Actions" description="Common workflows" />
          <div className="grid gap-2 px-5 pb-5 pt-3">
            {quick.map((q) => (
              <button key={q.label} onClick={q.onClick} disabled={!q.perm} title={q.perm ? undefined : "Not available for your role"}
                className="group flex items-center gap-3 rounded-xl border border-line px-3.5 py-3 text-left transition-colors hover:border-brand-200 hover:bg-brand-50/40 disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:border-line">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><q.icon className="h-4 w-4" /></span>
                <span className="flex-1 text-[13.5px] font-medium text-ink-900">{q.label}</span>
                <ArrowRight className="h-4 w-4 text-ink-300 group-hover:text-brand-500" />
              </button>
            ))}
          </div>
        </Card></Reveal>
      </Stagger>
      <ImportAssetsModal open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
