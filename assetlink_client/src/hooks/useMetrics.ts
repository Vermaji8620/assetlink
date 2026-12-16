"use client";

import { useMemo } from "react";
import { useApp } from "@/context/AppStore";
import { asOfFor, fyEnd, fyLabel, fyStart, latestPosted, openPeriod, totals } from "@/lib/analytics";
import { assetValues, isDepreciable } from "@/lib/depreciation";
import type { Asset } from "@/types";

/** Reporting context for the selected fiscal year. */
export function useReporting() {
  const { data, fiscalYear } = useApp();
  return useMemo(() => {
    const sm = data.org.fiscalYearStartMonth;
    const asOf = asOfFor(data, fiscalYear);
    return {
      asOf,
      fy: fiscalYear,
      fyLabel: fyLabel(fiscalYear, sm),
      start: fyStart(fiscalYear, sm),
      end: fyEnd(fiscalYear, sm),
      posted: latestPosted(data),
      open: openPeriod(data),
      totals: totals(data.assets, asOf),
    };
  }, [data, fiscalYear]);
}

export interface AssetRow extends Asset {
  accumulated: number;
  nbv: number;
  fully: boolean;
  remainingMonths: number | null;
  monthly: number;
  pending: boolean;
}

/** Assets with derived values as of the reporting date. */
export function useAssetRows(asOf: string) {
  const { data } = useApp();
  const posted = latestPosted(data);
  return useMemo<AssetRow[]>(
    () =>
      data.assets.map((a) => {
        const v = assetValues(a, asOf);
        const pending = isDepreciable(a.method) && a.status !== "Disposed" && a.status !== "Draft" && (!a.usefulLifeYears || a.depreciatedThrough < (data.registerAsOf ?? posted));
        return { ...a, accumulated: v.accumulated, nbv: v.nbv, fully: v.fully, remainingMonths: v.remainingMonths, monthly: v.monthly, pending };
      }),
    [data.assets, data.registerAsOf, asOf, posted],
  );
}
