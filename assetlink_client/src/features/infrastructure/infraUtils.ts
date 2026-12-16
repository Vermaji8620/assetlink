import type { Asset, ConditionAssessment, ReviewStatus } from "@/types";
import { addMonthsEnd, parseDate } from "@/utils/format";

/** Assessment interval used by this demo: bridges annually, other networks at least every three years (GASB 34 minimum). */
export const intervalMonths = (a: Asset) => (a.infraType === "Bridges" ? 12 : 36);

export function infraStatus(a: Asset, assessments: ConditionAssessment[], today: string) {
  const list = assessments.filter((x) => x.assetId === a.id).sort((x, y) => x.date.localeCompare(y.date) || (x.recordedAt ?? "").localeCompare(y.recordedAt ?? ""));
  const latest = list[list.length - 1];
  const nextDue = latest ? addMonthsEnd(latest.date, intervalMonths(a)) : undefined;
  const overdue = !!nextDue && parseDate(nextDue) < parseDate(today);
  const dueSoon = !!nextDue && !overdue && parseDate(nextDue) <= parseDate(addMonthsEnd(today, 6));
  let review: ReviewStatus = "Not Applicable";
  if (a.method === "Modified Approach") {
    if (!latest || overdue || (a.targetCondition && latest.score < a.targetCondition)) review = "Requires Attention";
    else if (dueSoon || (a.targetCondition && latest.score < a.targetCondition + 5)) review = "Pending Review";
    else review = "Reviewed";
  } else if (overdue) review = "Pending Review";
  return { list, latest, nextDue, overdue, dueSoon, review };
}
