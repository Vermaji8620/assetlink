/** Builds report content from the active dataset. The same structure drives the preview, PDF, CSV and print. */
import type { Asset, OrgData } from "@/types";
import type { ReportKey } from "./catalog";
import { CATEGORIES, fyEnd, fyStart, depreciationByMonth, reportingCutoff } from "@/lib/analytics";
import { assetValues, grossCost, isDepreciable, onBooks, postedAccumulated } from "@/lib/depreciation";
import { addMonthsEnd, fmtDate, fmtUSD, monthLabel, parseDate } from "@/utils/format";
import { infraStatus } from "@/features/infrastructure/infraUtils";

export interface ReportFilters {
  fiscalYear: number;
  period: "FY" | "Q1" | "Q2" | "Q3" | "Q4";
  department: string;
  category: string;
  framework: "GASB 34" | "FASB ASC 360";
  funding: string;
}
export interface ReportTable { title?: string; head: string[]; body: (string | number)[][]; foot?: (string | number)[]; rightAlignFrom?: number; emphasis?: number[] }
export interface BuiltReport { title: string; periodLabel: string; begin: string; asOf: string; summary: [string, string][]; tables: ReportTable[]; notes: string[]; csv: { head: string[]; rows: (string | number)[][] } }

const money = (n: number) => fmtUSD(n, true);
const neg = (n: number) => n === 0 ? money(0) : `(${money(Math.abs(n))})`;

export function periodRange(data: OrgData, f: ReportFilters) {
  const sm = data.org.fiscalYearStartMonth;
  const s = fyStart(f.fiscalYear, sm);
  const e = fyEnd(f.fiscalYear, sm);
  if (f.period === "FY") return { begin: s, end: e };
  const q = Number(f.period[1]) - 1;
  const sd = parseDate(s);
  const bd = new Date(sd.getFullYear(), sd.getMonth() + q * 3, 1);
  return { begin: `${bd.getFullYear()}-${String(bd.getMonth() + 1).padStart(2, "0")}-01`, end: addMonthsEnd(s, q * 3 + 2) };
}

interface Group { label: string; pred: (a: Asset) => boolean }

function roll(assets: Asset[], prior: string, end: string, pred: (a: Asset) => boolean) {
  const list = assets.filter(pred);
  const beginning = list.filter((a) => onBooks(a, prior)).reduce((s, a) => s + grossCost(a), 0);
  const increases = list.filter((a) => a.status !== "Draft" && parseDate(a.acquisitionDate) > parseDate(prior) && parseDate(a.acquisitionDate) <= parseDate(end)).reduce((s, a) => s + grossCost(a), 0);
  const decreases = list.filter((a) => a.disposal && parseDate(a.disposal.date) > parseDate(prior) && parseDate(a.disposal.date) <= parseDate(end) && parseDate(a.acquisitionDate) <= parseDate(end)).reduce((s, a) => s + grossCost(a), 0);
  const accBegin = list.filter((a) => onBooks(a, prior)).reduce((s, a) => s + postedAccumulated(a, prior), 0);
  const accDecr = list.filter((a) => a.disposal && parseDate(a.disposal.date) > parseDate(prior) && parseDate(a.disposal.date) <= parseDate(end)).reduce((s, a) => s + postedAccumulated(a, a.disposal!.date), 0);
  const accEnd = list.filter((a) => onBooks(a, end)).reduce((s, a) => s + postedAccumulated(a, end), 0);
  return { beginning, increases, decreases, ending: beginning + increases - decreases, accBegin, accIncr: accEnd - accBegin + accDecr, accDecr, accEnd };
}

export function buildReport(key: ReportKey, title: string, data: OrgData, f: ReportFilters): BuiltReport {
  const sm = data.org.fiscalYearStartMonth;
  const range = periodRange(data, f);
  const asOf = reportingCutoff(data, range.end);
  if (asOf < range.begin) throw new Error("Choose a reporting period that has started.");
  const prior = addMonthsEnd(range.begin, -1);
  const fyName = sm === 1 ? `FY ${f.fiscalYear}` : `FY ${f.fiscalYear - 1}–${String(f.fiscalYear).slice(2)}`;
  const periodLabel = `${f.period === "FY" ? fyName : `${f.period} ${fyName}`} · ${fmtDate(range.begin)} – ${fmtDate(asOf)}${asOf < range.end ? " (as of)" : ""}`;
  const filt = (a: Asset) => (!f.department || a.department === f.department) && (!f.category || a.category === f.category) && (!f.funding || a.fundingSource === f.funding);
  const assets = data.assets.filter(filt);
  const onB = assets.filter((a) => onBooks(a, asOf));
  const vals = (a: Asset) => assetValues(a, asOf);
  const totals = onB.reduce((t, a) => { const v = vals(a); return { cost: t.cost + v.cost, acc: t.acc + v.accumulated, nbv: t.nbv + v.nbv }; }, { cost: 0, acc: 0, nbv: 0 });
  const baseSummary: [string, string][] = [["Capital assets (gross)", money(totals.cost)], ["Accumulated depreciation", money(totals.acc)], ["Net book value", money(totals.nbv)], ["Assets included", String(onB.length)]];
  const filterNote = [f.department && `Department: ${f.department}`, f.category && `Category: ${f.category}`, f.funding && `Funding source: ${f.funding}`].filter(Boolean).join(" · ");
  const notes = [
    "Unaudited. Prepared from the AssetLink capital asset register for internal review and audit preparation.",
    "Depreciation is calculated with the full-month convention from each asset’s in-service month.",
    ...(filterNote ? [`Filters applied — ${filterNote}.`] : []),
  ];
  const out = (tables: ReportTable[], summary = baseSummary, extraNotes: string[] = []): BuiltReport => ({
    title, periodLabel, begin: range.begin, asOf, summary, tables, notes: [...extraNotes, ...notes],
    csv: { head: tables[0]?.head ?? [], rows: [...(tables[0]?.body ?? []), ...(tables[0]?.foot ? [tables[0].foot] : [])] },
  });

  const rollTable = (groups: Group[], heading: string): ReportTable => {
    const rows = groups.map((g) => ({ g, r: roll(assets, prior, asOf, g.pred) })).filter((x) => x.r.beginning || x.r.ending || x.r.increases);
    const sum = rows.reduce((t, x) => ({ b: t.b + x.r.beginning, i: t.i + x.r.increases, d: t.d + x.r.decreases, e: t.e + x.r.ending }), { b: 0, i: 0, d: 0, e: 0 });
    return { title: heading, head: ["", "Beginning balance", "Increases", "Decreases", "Ending balance"], body: rows.map((x) => [x.g.label, money(x.r.beginning), money(x.r.increases), neg(x.r.decreases), money(x.r.ending)]), foot: [`Total ${heading.toLowerCase()}`, money(sum.b), money(sum.i), neg(sum.d), money(sum.e)] };
  };
  const accTable = (groups: Group[]): ReportTable => {
    const rows = groups.map((g) => ({ g, r: roll(assets, prior, asOf, g.pred) })).filter((x) => x.r.accBegin || x.r.accEnd || x.r.accIncr || x.r.accDecr);
    const sum = rows.reduce((t, x) => ({ b: t.b + x.r.accBegin, i: t.i + x.r.accIncr, d: t.d + x.r.accDecr, e: t.e + x.r.accEnd }), { b: 0, i: 0, d: 0, e: 0 });
    return { title: "Less accumulated depreciation for", head: ["", "Beginning balance", "Increases", "Decreases", "Ending balance"], body: rows.map((x) => [x.g.label, neg(x.r.accBegin), neg(x.r.accIncr), money(x.r.accDecr), neg(x.r.accEnd)]), foot: ["Total accumulated depreciation", neg(sum.b), neg(sum.i), money(sum.d), neg(sum.e)] };
  };
  const nonDepGroups: Group[] = [
    { label: "Land", pred: (a) => a.category === "Land" && !isDepreciable(a.method) },
    { label: "Infrastructure — modified approach", pred: (a) => a.category === "Infrastructure" && a.method === "Modified Approach" },
    { label: "Other non-depreciable assets", pred: (a) => a.category !== "Land" && !(a.category === "Infrastructure" && a.method === "Modified Approach") && !isDepreciable(a.method) },
  ];
  const depGroups: Group[] = [
    { label: "Buildings and facilities", pred: (a) => a.category === "Buildings and Facilities" && isDepreciable(a.method) },
    { label: "Infrastructure", pred: (a) => a.category === "Infrastructure" && isDepreciable(a.method) },
    { label: "Machinery and equipment", pred: (a) => a.category === "Machinery and Equipment" && isDepreciable(a.method) },
    { label: "Vehicles", pred: (a) => a.category === "Vehicles" && isDepreciable(a.method) },
    { label: "Technology assets", pred: (a) => a.category === "Technology Assets" && isDepreciable(a.method) },
    { label: "Land", pred: (a) => a.category === "Land" && isDepreciable(a.method) },
  ];

  switch (key) {
    case "register":
      return out([{ head: ["Asset ID", "Asset", "Category", "Department", "Acquired", "Cost", "Accum. depreciation", "Net book value"], rightAlignFrom: 5,
        body: onB.sort((a, b) => a.id.localeCompare(b.id)).map((a) => { const v = vals(a); return [a.id, a.name, a.category, a.department, fmtDate(a.acquisitionDate), money(v.cost), money(v.accumulated), money(v.nbv)]; }),
        foot: ["", `Total (${onB.length})`, "", "", "", money(totals.cost), money(totals.acc), money(totals.nbv)] }]);
    case "capital-summary":
    case "by-department": {
      const keys = key === "capital-summary" ? CATEGORIES : [...new Set([...data.org.departments, ...onB.map(a => a.department)])];
      const rows = keys.map((k) => { const l = onB.filter((a) => (key === "capital-summary" ? a.category : a.department) === k); const t = l.reduce((s, a) => { const v = vals(a); return { c: s.c + v.cost, a: s.a + v.accumulated, n: s.n + v.nbv }; }, { c: 0, a: 0, n: 0 }); return { k, cnt: l.length, ...t }; }).filter((r) => r.cnt);
      return out([{ head: [key === "capital-summary" ? "Category" : "Department", "Assets", "Gross cost", "Accumulated depreciation", "Net book value", "% of total cost"],
        body: rows.map((r) => [r.k, r.cnt, money(r.c), money(r.a), money(r.n), `${((r.c / (totals.cost || 1)) * 100).toFixed(1)}%`]),
        foot: ["Total", onB.length, money(totals.cost), money(totals.acc), money(totals.nbv), "100.0%"] }]);
    }
    case "additions-disposals": {
      const adds = assets.filter((a) => a.status !== "Draft" && parseDate(a.acquisitionDate) > parseDate(prior) && parseDate(a.acquisitionDate) <= parseDate(asOf));
      const disp = assets.filter((a) => a.disposal && parseDate(a.disposal.date) > parseDate(prior) && parseDate(a.disposal.date) <= parseDate(asOf));
      return out([
        { title: "Additions", head: ["Asset ID", "Asset", "Category", "Acquired", "Cost"], rightAlignFrom: 4, body: adds.map((a) => [a.id, a.name, a.category, fmtDate(a.acquisitionDate), money(grossCost(a))]), foot: ["", `Total additions (${adds.length})`, "", "", money(adds.reduce((s, a) => s + grossCost(a), 0))] },
        { title: "Disposals", head: ["Asset ID", "Asset", "Method", "Disposed", "Cost", "Accum. depreciation", "Proceeds"], rightAlignFrom: 4, body: disp.map((a) => [a.id, a.name, a.disposal!.method, fmtDate(a.disposal!.date), money(grossCost(a)), money(postedAccumulated(a, a.disposal!.date)), money(a.disposal!.proceeds)]), foot: ["", `Total disposals (${disp.length})`, "", "", money(disp.reduce((s, a) => s + grossCost(a), 0)), money(disp.reduce((s, a) => s + postedAccumulated(a, a.disposal!.date), 0)), money(disp.reduce((s, a) => s + a.disposal!.proceeds, 0))] },
      ], [["Additions", money(adds.reduce((s, a) => s + grossCost(a), 0))], ["Disposals (cost)", money(disp.reduce((s, a) => s + grossCost(a), 0))], ["Net change", money(adds.reduce((s, a) => s + grossCost(a), 0) - disp.reduce((s, a) => s + grossCost(a), 0))], ["Assets added / disposed", `${adds.length} / ${disp.length}`]]);
    }
    case "carrying-value":
      return out([{ head: ["Asset ID", "Asset", "Method", "Cost", "Net book value", "% of cost remaining"], rightAlignFrom: 3,
        body: onB.map((a) => { const v = vals(a); return [a.id, a.name, a.method, money(v.cost), money(v.nbv), `${((v.nbv / (v.cost || 1)) * 100).toFixed(1)}%`]; }), foot: ["", "Total", "", money(totals.cost), money(totals.nbv), `${((totals.nbv / (totals.cost || 1)) * 100).toFixed(1)}%`] }]);
    case "dep-schedule": {
      const dep = onB.filter((a) => isDepreciable(a.method));
      const exp = (a: Asset) => postedAccumulated(a, asOf) - (onBooks(a, prior) ? postedAccumulated(a, prior) : 0);
      return out([{ head: ["Asset ID", "Asset", "Method", "Life", "Period expense", "Accumulated", "Net book value"], rightAlignFrom: 3,
        body: dep.map((a) => { const v = vals(a); return [a.id, a.name, a.method, a.usefulLifeYears ? `${a.usefulLifeYears} yrs` : "Missing", money(exp(a)), money(v.accumulated), money(v.nbv)]; }),
        foot: ["", "Total", "", "", money(dep.reduce((s, a) => s + exp(a), 0)), money(dep.reduce((s, a) => s + vals(a).accumulated, 0)), money(dep.reduce((s, a) => s + vals(a).nbv, 0))] }]);
    }
    case "annual-dep": {
      const months = depreciationByMonth({ ...data, assets }, f.fiscalYear).filter((m) => parseDate(m.period) >= parseDate(range.begin) && parseDate(m.period) <= parseDate(range.end));
      const byCat = CATEGORIES.map((c) => { const r = roll(assets, prior, asOf, (a) => a.category === c); return [c, money(r.accIncr)] as [string, string]; }).filter((r) => r[1] !== money(0));
      return out([
        { title: "Depreciation expense by month", head: ["Period", "Posted", "Projected (open)"], body: months.map((m) => [monthLabel(m.period), money(m.posted), money(m.projected)]), foot: ["Total", money(months.reduce((s, m) => s + m.posted, 0)), money(months.reduce((s, m) => s + m.projected, 0))] },
        { title: "Posted depreciation by category", head: ["Category", "Depreciation expense"], body: byCat },
      ], [["Posted expense", money(months.reduce((s, m) => s + m.posted, 0))], ["Projected remaining", money(months.reduce((s, m) => s + m.projected, 0))], ["Accumulated depreciation", money(totals.acc)], ["Net book value", money(totals.nbv)]]);
    }
    case "accumulated-dep":
      return out([accTable(depGroups)]);
    case "remaining-life": {
      const dep = onB.filter((a) => isDepreciable(a.method)).map((a) => ({ a, v: vals(a) })).sort((x, y) => (x.v.remainingMonths ?? 9e9) - (y.v.remainingMonths ?? 9e9));
      return out([{ head: ["Asset ID", "Asset", "Useful life", "Remaining", "Net book value", "Status"], rightAlignFrom: 2,
        body: dep.map(({ a, v }) => [a.id, a.name, a.usefulLifeYears ? `${a.usefulLifeYears} yrs` : "Missing", v.remainingMonths === null ? "—" : `${Math.floor(v.remainingMonths / 12)}y ${v.remainingMonths % 12}m`, money(v.nbv), v.fully ? "Fully depreciated" : v.remainingMonths !== null && v.remainingMonths <= 12 ? "Within 12 months" : "In service"]) }]);
    }
    case "infra-register": {
      const infra = onB.filter((a) => a.category === "Infrastructure");
      return out([{ head: ["Asset ID", "Infrastructure asset", "Network / subsystem", "Approach", "Value", "Net book value"], rightAlignFrom: 4,
        body: infra.map((a) => [a.id, a.name, `${a.network ?? ""} / ${a.subsystem ?? ""}`, a.method === "Modified Approach" ? "Modified approach" : `Depreciated (${a.usefulLifeYears} yrs)`, money(grossCost(a)), money(vals(a).nbv)]),
        foot: ["", `Total (${infra.length})`, "", "", money(infra.reduce((s, a) => s + grossCost(a), 0)), money(infra.reduce((s, a) => s + vals(a).nbv, 0))] }]);
    }
    case "condition-assessment": {
      const mod = onB.filter((a) => a.method === "Modified Approach");
      return out([{ head: ["Asset", "Target", "Assessment 1", "Assessment 2", "Latest", "Status"], rightAlignFrom: 1,
        body: mod.map((a) => { const s = infraStatus(a, data.assessments.filter(x => x.date <= asOf), asOf); const l = s.list.slice(-3); const cell = (i: number) => (l[i] ? `${l[i].score} (${l[i].date.slice(0, 4)})` : "—"); return [a.name, a.targetCondition ?? "—", cell(l.length - 3), cell(l.length - 2), cell(l.length - 1), !s.latest || !a.targetCondition ? "Not assessed against target" : s.latest.score >= a.targetCondition ? "At/above target" : "Below target"]; }) }],
        [["Modified-approach assets", String(mod.length)], ["Carrying value (not depreciated)", money(mod.reduce((s, a) => s + grossCost(a), 0))], ["Below target", String(mod.filter((a) => { const s = infraStatus(a, data.assessments.filter(x => x.date <= asOf), asOf); return s.latest && a.targetCondition && s.latest.score < a.targetCondition; }).length)], ["Framework", "GASB 34"]],
        ["Presented in the style of required supplementary information for infrastructure reported using the modified approach."]);
    }
    case "preservation": {
      const ids = new Set(assets.map(asset => asset.id));
      const rows = data.assessments.filter(x => ids.has(x.assetId) && x.date >= range.begin && x.date <= asOf).sort((a, b) => a.date.localeCompare(b.date));
      return out([{ head: ["Asset", "Period", "Estimated", "Actual", "Variance"], rightAlignFrom: 2,
        body: rows.map((x) => [data.assets.find((a) => a.id === x.assetId)?.name ?? x.assetId, x.date.slice(0, 4), money(x.estimatedPreservation), money(x.preservationSpend), x.preservationSpend >= x.estimatedPreservation ? money(x.preservationSpend - x.estimatedPreservation) : neg(x.estimatedPreservation - x.preservationSpend)]),
        foot: ["Total", "", money(rows.reduce((s, x) => s + x.estimatedPreservation, 0)), money(rows.reduce((s, x) => s + x.preservationSpend, 0)), ""] }]);
    }
    case "grant-assets": {
      const g = onB.filter((a) => a.grantId);
      return out([{ head: ["Asset ID", "Asset", "Grant", "Asset cost", "Grant-funded", "Net book value"], rightAlignFrom: 3,
        body: g.map((a) => [a.id, a.name, a.grantId!, money(grossCost(a)), money(a.grantAmount ?? 0), money(vals(a).nbv)]),
        foot: ["", `Total (${g.length})`, "", money(g.reduce((s, a) => s + grossCost(a), 0)), money(g.reduce((s, a) => s + (a.grantAmount ?? 0), 0)), money(g.reduce((s, a) => s + vals(a).nbv, 0))] },
        { title: "By grant", head: ["Grant", "Funder", "Award", "Allocated", "Unallocated"], rightAlignFrom: 2,
          body: data.grants.filter(gr => g.some(a => a.grantId === gr.id)).map((gr) => { const al = g.filter(a => a.grantId === gr.id).reduce((s, a) => s + (a.grantAmount ?? 0), 0); return [gr.name, gr.funder, money(gr.award), money(al), money(gr.award - al)]; }) }]);
    }
    case "grant-restrictions": {
      const ids = new Set(onB.map(a => a.grantId));
      const grants = data.grants.filter(g => g.startDate <= asOf && g.endDate >= range.begin && (!(f.department || f.category || f.funding) || ids.has(g.id)));
      return out([{ head: ["Grant", "Restriction", "Review date", "Status"], rightAlignFrom: 99, body: grants.flatMap(g => g.restrictions.map(r => [g.name, r.text, r.reviewDate ? fmtDate(r.reviewDate) : "—", g.status])) }]);
    }
    case "disposition-restrictions": {
      const g = onB.filter(a => a.grantId);
      return out([{ head: ["Asset", "Grant", "Status", "Disposition requirements"], rightAlignFrom: 99, body: g.map((a) => [a.name, data.grants.find((x) => x.id === a.grantId)?.name ?? a.grantId!, a.status, a.dispositionRequirements || data.grants.find((x) => x.id === a.grantId)?.dispositionConditions || "—"]) }]);
    }
    case "fasb-assets": {
      const groups: Group[] = [{ label: "Land", pred: (a) => a.category === "Land" }, ...depGroups.filter(g => g.label !== "Land").map((g) => ({ ...g, label: g.label === "Infrastructure" ? "Land improvements & infrastructure" : g.label })), ...nonDepGroups.slice(1)];
      const rows = groups.map((g) => ({ g, r: roll(assets, prior, asOf, g.pred) })).filter((x) => x.r.ending);
      const gross = rows.reduce((s, x) => s + x.r.ending, 0);
      const acc = rows.reduce((s, x) => s + x.r.accEnd, 0);
      const expense = rows.reduce((s, x) => s + x.r.accIncr, 0);
      return out([{ title: "Property and equipment", head: ["", `As of ${fmtDate(asOf)}`], body: [...rows.map((x) => [x.g.label, money(x.r.ending)]), ["Less accumulated depreciation", neg(acc)]], foot: ["Property and equipment, net", money(gross - acc)] }],
        [["Property and equipment, gross", money(gross)], ["Accumulated depreciation", money(acc)], ["Property and equipment, net", money(gross - acc)], ["Depreciation expense (period)", money(expense)]],
        [`Depreciation expense for the period was ${money(expense)}. Property and equipment are stated at cost, or fair value at the date of contribution for donated items, and depreciated using the methods shown in the asset register (FASB ASC 360 presentation).`]);
    }
    case "gasb-capital":
    case "capital-note":
    default: {
      const nd = rollTable(nonDepGroups, "Capital assets, not being depreciated");
      const d = rollTable(depGroups, "Capital assets, being depreciated");
      const acc = accTable(depGroups);
      const depEnd = depGroups.reduce((s, g) => s + roll(assets, prior, asOf, g.pred).ending, 0);
      const depBegin = depGroups.reduce((s, g) => s + roll(assets, prior, asOf, g.pred).beginning, 0);
      const accEnd = depGroups.reduce((s, g) => s + roll(assets, prior, asOf, g.pred).accEnd, 0);
      const accBegin = depGroups.reduce((s, g) => s + roll(assets, prior, asOf, g.pred).accBegin, 0);
      const ndEnd = nonDepGroups.reduce((s, g) => s + roll(assets, prior, asOf, g.pred).ending, 0);
      const ndBegin = nonDepGroups.reduce((s, g) => s + roll(assets, prior, asOf, g.pred).beginning, 0);
      const net: ReportTable = { head: ["", "Beginning balance", "", "", "Ending balance"], body: [["Total capital assets being depreciated, net", money(depBegin - accBegin), "", "", money(depEnd - accEnd)]], foot: ["Capital assets, net", money(ndBegin + depBegin - accBegin), "", "", money(ndEnd + depEnd - accEnd)] };
      const departments = [...new Set([...data.org.departments, ...assets.map(a => a.department)])];
      const expenseByDept = departments.map((dep) => [dep, money(roll(assets, prior, asOf, (a) => a.department === dep && isDepreciable(a.method)).accIncr)] as [string, string]).filter((r) => r[1] !== money(0));
      return out([nd, d, acc, net, { title: "Depreciation expense was charged to functions/programs as follows", head: ["Function", "Amount"], body: expenseByDept, foot: ["Total depreciation expense", money(depGroups.reduce((s, g) => s + roll(assets, prior, asOf, g.pred).accIncr, 0))] }],
        [["Capital assets, net (ending)", money(ndEnd + depEnd - accEnd)], ["Not being depreciated", money(ndEnd)], ["Being depreciated (gross)", money(depEnd)], ["Accumulated depreciation", money(accEnd)]],
        [f.framework === "GASB 34" ? "Capital asset activity presented in the format of a GASB 34 capital asset note disclosure. Infrastructure reported using the modified approach is not depreciated." : "Capital asset activity presented for an organization reporting under FASB ASC 360."]);
    }
  }
}
