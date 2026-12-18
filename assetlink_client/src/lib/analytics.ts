/** Derived analytics. Every dashboard and report figure is computed here from the active dataset. */
import type { Asset, AssetCategory, OrgData } from "@/types";
import { addMonthsEnd, monthEnd, parseDate } from "@/utils/format";
import { assetValues, grossCost, isDepreciable, maxDate, minDate, monthlyDepreciation, onBooks, postedAccumulated } from "./depreciation";

export const CATEGORIES: AssetCategory[] = [
  "Infrastructure",
  "Buildings and Facilities",
  "Vehicles",
  "Machinery and Equipment",
  "Technology Assets",
  "Land",
];

/** Fiscal year is named by the calendar year in which it ends. */
export function fyEnd(fy: number, startMonth: number) {
  if (startMonth === 1) return `${fy}-12-31`;
  return monthEnd(fy, startMonth - 2);
}
export function fyStart(fy: number, startMonth: number) {
  if (startMonth === 1) return `${fy}-01-01`;
  return `${fy - 1}-${String(startMonth).padStart(2, "0")}-01`;
}
export function fyOf(date: string, startMonth: number) {
  const d = parseDate(date);
  if (startMonth === 1) return d.getFullYear();
  return d.getMonth() + 1 >= startMonth ? d.getFullYear() + 1 : d.getFullYear();
}
export function fyLabel(fy: number, startMonth: number) {
  if (startMonth === 1) return `FY ${fy}`;
  return `FY ${fy - 1}–${String(fy).slice(2)}`;
}

/** Latest posted depreciation period for the organization. */
export function latestPosted(data: OrgData) {
  if (data.runs.length) return data.runs.reduce((m, r) => maxDate(m, r.periodEnd), data.runs[0].periodEnd);
  const fromAssets = data.assets.filter((a) => a.depreciatedThrough).reduce((m, a) => maxDate(m, a.depreciatedThrough), "1900-01-31");
  // A brand-new workspace has posted nothing yet: treat the prior month as the last closed period.
  if (fromAssets === "1900-01-31") { const t = new Date(); return monthEnd(t.getFullYear(), t.getMonth() - 1); }
  return fromAssets;
}
export const openPeriod = (data: OrgData) => addMonthsEnd(latestPosted(data), 1);

/** Fiscal years with posted activity, newest first. The default is the year containing the latest posted period. */
export function availableFiscalYears(data: OrgData) {
  const sm = data.org.fiscalYearStartMonth;
  const cur = fyOf(data.registerAsOf ?? latestPosted(data), sm);
  const years = new Set([cur, cur - 1, cur - 2]);
  for (const asset of data.assets) {
    if (asset.status === "Draft") continue;
    const acquired = fyOf(asset.acquisitionDate, sm);
    if (acquired <= cur) years.add(acquired);
    if (asset.disposal) years.add(fyOf(asset.disposal.date, sm));
  }
  for (const run of data.runs) years.add(fyOf(run.periodEnd, sm));
  return [...years].sort((a, b) => b - a);
}

/** Include recorded activity through the requested period, including posted month-end entries. */
export function reportingCutoff(data: OrgData, periodEnd: string) {
  const posted = latestPosted(data);
  const available = data.registerAsOf
    ? data.runs.length ? maxDate(data.registerAsOf, posted) : data.registerAsOf
    : posted;
  return minDate(periodEnd, available);
}

export const asOfFor = (data: OrgData, fy: number) => reportingCutoff(data, fyEnd(fy, data.org.fiscalYearStartMonth));

export function totals(assets: Asset[], asOf: string) {
  let gross = 0, accumulated = 0, count = 0, grantFunded = 0, depreciable = 0;
  for (const a of assets) {
    if (!onBooks(a, asOf)) continue;
    const v = assetValues(a, asOf);
    gross += v.cost;
    accumulated += v.accumulated;
    count++;
    if (a.grantId) grantFunded++;
    if (isDepreciable(a.method)) depreciable += v.cost;
  }
  return { gross, accumulated, nbv: gross - accumulated, count, grantFunded, depreciable };
}

export function byCategory(assets: Asset[], asOf: string) {
  return CATEGORIES.map((c) => {
    const list = assets.filter((a) => a.category === c && onBooks(a, asOf));
    const t = totals(list, asOf);
    return { category: c, gross: t.gross, nbv: t.nbv, accumulated: t.accumulated, count: t.count };
  });
}

export function byDepartment(assets: Asset[], asOf: string, departments: string[]) {
  return [...new Set([...departments, ...assets.map(asset => asset.department)])]
    .map((d) => {
      const t = totals(assets.filter((a) => a.department === d), asOf);
      return { department: d, gross: t.gross, nbv: t.nbv, count: t.count };
    })
    .filter((d) => d.count > 0)
    .sort((a, b) => b.gross - a.gross);
}

/** Month-end gross vs net book value for the 12 months ending at `asOf`. */
export function valueOverTime(assets: Asset[], asOf: string) {
  const out: { period: string; gross: number; nbv: number; accumulated: number; count: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const p = i === 0 ? asOf : addMonthsEnd(asOf, -i);
    const t = totals(assets, p);
    out.push({ period: p, gross: t.gross, nbv: t.nbv, accumulated: t.accumulated, count: t.count });
  }
  return out;
}

/** Monthly depreciation expense across a fiscal year: posted months vs projected open months. */
export function depreciationByMonth(data: OrgData, fy: number) {
  const sm = data.org.fiscalYearStartMonth;
  const start = fyStart(fy, sm);
  const posted = latestPosted(data);
  const out: { period: string; posted: number; projected: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const p = addMonthsEnd(start, i);
    const isPosted = parseDate(p) <= parseDate(posted);
    let amt = 0;
    for (const a of data.assets) {
      if (isPosted && a.depreciationEntries) {
        amt += a.depreciationEntries.reduce((sum, entry) => sum + (entry.periodEnd === p ? entry.cents : 0), 0) / 100;
        continue;
      }
      if (!isDepreciable(a.method) || !onBooks(a, p)) continue;
      if (isPosted) {
        if (parseDate(p) > parseDate(a.depreciatedThrough)) continue;
        amt += postedAccumulated(a, p) - postedAccumulated(a, addMonthsEnd(p, -1));
      } else amt += monthlyDepreciation(a, p);
    }
    out.push({ period: p, posted: isPosted ? Math.round(amt * 100) / 100 : 0, projected: isPosted ? 0 : Math.round(amt * 100) / 100 });
  }
  return out;
}

/** Capital asset rollforward for a fiscal year (GASB-style note disclosure layout). */
export function rollforward(assets: Asset[], begin: string, end: string, filter?: (a: Asset) => boolean) {
  const list = filter ? assets.filter(filter) : assets;
  const prior = addMonthsEnd(begin, -1);
  const rows = CATEGORIES.map((cat) => {
    const inCat = list.filter((a) => a.category === cat);
    const beginning = inCat.filter((a) => onBooks(a, prior)).reduce((s, a) => s + grossCost(a), 0);
    const additions = inCat
      .filter((a) => a.status !== "Draft" && parseDate(a.acquisitionDate) > parseDate(prior) && parseDate(a.acquisitionDate) <= parseDate(end))
      .reduce((s, a) => s + grossCost(a), 0);
    const disposals = inCat
      .filter((a) => a.disposal && parseDate(a.disposal.date) > parseDate(prior) && parseDate(a.disposal.date) <= parseDate(end) && parseDate(a.acquisitionDate) <= parseDate(end))
      .reduce((s, a) => s + grossCost(a), 0);
    const nonDep = inCat.length > 0 && inCat.every((a) => !isDepreciable(a.method));
    // Accumulated depreciation movement
    const accBegin = inCat.filter((a) => onBooks(a, prior)).reduce((s, a) => s + postedAccumulated(a, prior), 0);
    const accDisposals = inCat
      .filter((a) => a.disposal && parseDate(a.disposal.date) > parseDate(prior) && parseDate(a.disposal.date) <= parseDate(end))
      .reduce((s, a) => s + postedAccumulated(a, a.disposal!.date), 0);
    const accEnd = inCat.filter((a) => onBooks(a, end)).reduce((s, a) => s + postedAccumulated(a, end), 0);
    const expense = accEnd - accBegin + accDisposals;
    return {
      category: cat,
      nonDepreciable: nonDep,
      beginning,
      additions,
      disposals,
      ending: beginning + additions - disposals,
      accBegin,
      expense,
      accDisposals,
      accEnd,
    };
  });
  return rows;
}

export function nonDepreciableSplit(assets: Asset[], asOf: string) {
  const onB = assets.filter((a) => onBooks(a, asOf));
  const land = onB.filter((a) => a.category === "Land").reduce((s, a) => s + grossCost(a), 0);
  const modified = onB.filter((a) => a.method === "Modified Approach").reduce((s, a) => s + grossCost(a), 0);
  return { land, modified };
}
