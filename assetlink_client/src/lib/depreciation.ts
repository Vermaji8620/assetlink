/**
 * Simplified demonstration depreciation engine.
 * Conventions (illustrative, not a certified accounting implementation):
 *  - Full-month convention: depreciation begins in the month the asset is placed in service.
 *  - Depreciable base = acquisition cost + capitalizable additional costs − salvage value.
 *  - Depreciation never reduces carrying value below salvage value.
 *  - Modified-approach infrastructure and non-depreciable assets (e.g., land) are not depreciated.
 */
import type { Asset, DepreciationMethod } from "@/types";
import { addMonthsEnd, monthEnd, monthIndex, parseDate } from "@/utils/format";

export const isDepreciable = (m: DepreciationMethod) => m !== "Modified Approach" && m !== "Non-Depreciable";

export const grossCost = (a: Pick<Asset, "acquisitionCost" | "additionalCosts">) => a.acquisitionCost + (a.additionalCosts || 0);
export const depreciableBase = (a: Pick<Asset, "acquisitionCost" | "additionalCosts" | "salvageValue">) =>
  Math.max(0, grossCost(a) - (a.salvageValue || 0));

export interface CalcInput {
  cost: number; // gross cost
  salvage: number;
  lifeYears: number | null;
  method: DepreciationMethod;
  inService: string;
  decliningRate?: number;
  totalUnits?: number;
  unitsUsed?: number;
  unitsAsOf?: string; // date the unitsUsed reading applies to
}

/** Months in service through the end of the month of `asOf` (inclusive). */
export function monthsInService(inService: string, asOf: string) {
  return Math.max(0, monthIndex(asOf) - monthIndex(inService) + 1);
}

/** Accumulated depreciation through the period ending `asOf`. */
export function accumulatedAt(c: CalcInput, asOf: string): number {
  if (!isDepreciable(c.method) || !c.lifeYears || c.lifeYears <= 0) return 0;
  const base = Math.max(0, c.cost - c.salvage);
  const months = monthsInService(c.inService, asOf);
  if (months === 0 || base === 0) return 0;
  const lifeMonths = c.lifeYears * 12;

  if (c.method === "Straight-Line") {
    return round2(Math.min(base, (base * months) / lifeMonths));
  }

  if (c.method === "Declining Balance") {
    const rate = (c.decliningRate ?? 2) / c.lifeYears;
    let bv = c.cost;
    let acc = 0;
    let remaining = months;
    for (let y = 0; y < c.lifeYears && remaining > 0; y++) {
      const isLast = y === c.lifeYears - 1;
      // Switch to straight-line over remaining life when it yields more (standard DDB practice).
      const yearsLeft = c.lifeYears - y;
      const db = bv * rate;
      const sl = (bv - c.salvage) / yearsLeft;
      let annual = isLast ? bv - c.salvage : Math.max(db, sl);
      annual = Math.min(annual, bv - c.salvage);
      const take = Math.min(12, remaining);
      const dep = (annual * take) / 12;
      acc += dep;
      bv -= dep;
      remaining -= take;
    }
    return round2(Math.min(base, acc));
  }

  if (c.method === "Units of Production") {
    if (!c.totalUnits || c.totalUnits <= 0) return 0;
    const used = c.unitsUsed ?? 0;
    // Spread recorded usage evenly between in-service and the reading date for historical views.
    const readingMonths = c.unitsAsOf ? monthsInService(c.inService, c.unitsAsOf) : months;
    const share = readingMonths > 0 ? Math.min(1, months / readingMonths) : 1;
    const units = Math.min(c.totalUnits, used * share);
    return round2(Math.min(base, (base * units) / c.totalUnits));
  }
  return 0;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export const toCalc = (a: Asset): CalcInput => ({
  cost: grossCost(a),
  salvage: a.salvageValue || 0,
  lifeYears: a.usefulLifeYears,
  method: a.method,
  inService: a.inServiceDate || a.acquisitionDate,
  decliningRate: a.decliningRate,
  totalUnits: a.totalUnits,
  unitsUsed: a.unitsUsed,
  unitsAsOf: a.depreciatedThrough,
});

/** Is the asset on the books at `asOf` (acquired on/before, not yet disposed)? */
export function onBooks(a: Asset, asOf: string) {
  if (a.status === "Draft") return false;
  if (parseDate(a.acquisitionDate) > parseDate(asOf)) return false;
  if (a.disposal && parseDate(a.disposal.date) <= parseDate(asOf)) return false;
  return true;
}

/** Posted (recorded) accumulated depreciation as of `asOf`, capped at the asset's last posted period. */
export function postedAccumulated(a: Asset, asOf: string) {
  if (a.depreciationEntries) return a.depreciationEntries.reduce((sum, entry) => sum + (entry.periodEnd <= asOf ? entry.cents : 0), 0) / 100;
  const cap = a.disposal ? minDate(a.disposal.date, a.depreciatedThrough) : a.depreciatedThrough;
  return accumulatedAt(toCalc(a), minDate(asOf, cap));
}

export function assetValues(a: Asset, asOf: string) {
  const cost = grossCost(a);
  const accumulated = postedAccumulated(a, asOf);
  const nbv = round2(cost - accumulated);
  const base = depreciableBase(a);
  const fully = isDepreciable(a.method) && base > 0 && accumulated >= base - 0.01;
  const lifeMonths = (a.usefulLifeYears ?? 0) * 12;
  const used = monthsInService(a.inServiceDate || a.acquisitionDate, minDate(asOf, a.depreciatedThrough));
  const remainingMonths = isDepreciable(a.method) && lifeMonths ? Math.max(0, lifeMonths - used) : null;
  const monthly = monthlyDepreciation(a, addMonthsEnd(a.depreciatedThrough, 1));
  return { cost, accumulated, nbv, fully, remainingMonths, monthly };
}

/** Depreciation for the single month ending `periodEnd` (projection, ignores posting cap). */
export function monthlyDepreciation(a: Asset, periodEnd: string) {
  const c = toCalc(a);
  c.unitsAsOf = undefined; // project evenly
  if (a.method === "Units of Production" && a.totalUnits && a.unitsUsed) {
    // project at the asset's historical average monthly usage
    const m = monthsInService(c.inService, a.depreciatedThrough) || 1;
    const perMonth = a.unitsUsed / m;
    const base = depreciableBase(a);
    const posted = postedAccumulated(a, a.depreciatedThrough);
    return round2(Math.max(0, Math.min(base - posted, (base * perMonth) / a.totalUnits)));
  }
  const prev = addMonthsEnd(periodEnd, -1);
  return round2(Math.max(0, accumulatedAt(c, periodEnd) - accumulatedAt(c, prev)));
}

export const minDate = (a: string, b: string) => (parseDate(a) <= parseDate(b) ? a : b);
export const maxDate = (a: string, b: string) => (parseDate(a) >= parseDate(b) ? a : b);

export interface ScheduleRow {
  label: string;
  periodEnd: string;
  beginning: number;
  depreciation: number;
  accumulated: number;
  ending: number;
  posted: boolean;
}

/** Annual schedule by fiscal year over the asset's useful life. */
export function annualSchedule(a: Asset, fyStartMonth: number): ScheduleRow[] {
  const c = toCalc(a);
  if (!isDepreciable(a.method) || !a.usefulLifeYears) return [];
  const start = parseDate(c.inService);
  // first fiscal year end on/after in-service
  const fyEndMonth0 = (fyStartMonth + 10) % 12; // month index of FY end
  let y = start.getFullYear();
  let end = monthEnd(y, fyEndMonth0);
  if (parseDate(end) < start) end = monthEnd(y + 1, fyEndMonth0);
  const rows: ScheduleRow[] = [];
  let prevAcc = 0;
  const cost = c.cost;
  const base = Math.max(0, c.cost - c.salvage);
  for (let i = 0; i < a.usefulLifeYears + 2; i++) {
    const uop = a.method === "Units of Production";
    const acc = a.depreciationEntries && (end <= a.depreciatedThrough || a.disposal)
      ? postedAccumulated(a, end) : uop ? projectedUop(a, end) : accumulatedAt(c, end);
    const dep = round2(acc - prevAcc);
    if (i > 0 && dep <= 0.005 && !a.depreciationEntries) break;
    const d = parseDate(end);
    rows.push({
      label: fyStartMonth === 1 ? `FY ${d.getFullYear()}` : `FY ${d.getFullYear()}`,
      periodEnd: end,
      beginning: round2(cost - prevAcc),
      depreciation: dep,
      accumulated: acc,
      ending: round2(cost - acc),
      posted: end <= a.depreciatedThrough || !!a.disposal,
    });
    prevAcc = acc;
    if (a.disposal && end >= a.disposal.date) break;
    if (acc >= base - 0.01) break;
    end = monthEnd(d.getFullYear() + 1, fyEndMonth0);
  }
  return rows;
}

function projectedUop(a: Asset, asOf: string) {
  if (parseDate(asOf) <= parseDate(a.depreciatedThrough)) return accumulatedAt(toCalc(a), asOf);
  const posted = postedAccumulated(a, a.depreciatedThrough);
  const months = monthIndex(asOf) - monthIndex(a.depreciatedThrough);
  let extra = 0;
  for (let i = 1; i <= months; i++) extra += monthlyDepreciation({ ...a }, addMonthsEnd(a.depreciatedThrough, i));
  return round2(Math.min(depreciableBase(a), posted + extra));
}

/** Standalone calculator used by the interactive calculator. */
export function calculatorSchedule(input: {
  cost: number;
  salvage: number;
  life: number;
  method: "Straight-Line" | "Declining Balance" | "Units of Production";
  rate: number;
  totalUnits: number;
  unitsPerYear: number[];
}) {
  const rows: { year: number; beginning: number; depreciation: number; accumulated: number; ending: number }[] = [];
  const base = Math.max(0, input.cost - input.salvage);
  let bv = input.cost;
  let acc = 0;
  for (let y = 1; y <= input.life; y++) {
    let dep = 0;
    if (input.method === "Straight-Line") dep = base / input.life;
    else if (input.method === "Declining Balance") {
      const yearsLeft = input.life - y + 1;
      dep = y === input.life ? bv - input.salvage : Math.max((bv * input.rate) / input.life, (bv - input.salvage) / yearsLeft);
    } else {
      const u = input.unitsPerYear[y - 1] ?? 0;
      dep = input.totalUnits > 0 ? (base * u) / input.totalUnits : 0;
    }
    dep = Math.max(0, Math.min(dep, bv - input.salvage));
    const beginning = bv;
    acc += dep;
    bv -= dep;
    rows.push({ year: y, beginning: round2(beginning), depreciation: round2(dep), accumulated: round2(acc), ending: round2(bv) });
  }
  return rows;
}
