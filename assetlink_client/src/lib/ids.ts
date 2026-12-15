import type { OrgData } from "@/types";

/** Next sequential asset ID for a year, e.g. AST-2026-005 (prefix follows the org's existing IDs). */
export function nextAssetId(data: OrgData, year: number, taken: string[] = []) {
  const prefix = data.assets[0]?.id.split("-")[0] ?? "AST";
  const ids = [...data.assets.map((a) => a.id), ...taken];
  const re = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  const max = ids.reduce((m, id) => {
    const r = id.match(re);
    return r ? Math.max(m, Number(r[1])) : m;
  }, 0);
  return `${prefix}-${year}-${String(max + 1).padStart(3, "0")}`;
}

export function nextGrantId(data: OrgData, year: number) {
  const prefix = data.grants[0]?.id.split("-")[0] ?? "GR";
  const re = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  const max = data.grants.reduce((m, g) => {
    const r = g.id.match(re);
    return r ? Math.max(m, Number(r[1])) : m;
  }, 0);
  return `${prefix}-${year}-${String(max + 1).padStart(2, "0")}`;
}
