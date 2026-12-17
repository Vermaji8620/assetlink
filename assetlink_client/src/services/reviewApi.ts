import type { AuditEntry, ConditionAssessment, DepreciationRun, Grant } from "@/types";
import { accountApi } from "./accountApi";
import { fetchRegister } from "./assetApi";

export async function fetchReportData(orgId: string) {
  const [register, grants, infrastructure, runs] = await Promise.all([
    fetchRegister(orgId),
    accountApi<Grant[]>("/grants", undefined, "GET", orgId),
    accountApi<{ assessments: ConditionAssessment[] }>("/infrastructure/assessments", undefined, "GET", orgId),
    accountApi<DepreciationRun[]>("/depreciation/runs", undefined, "GET", orgId),
  ]);
  return { assets: register.assets, registerAsOf: register.registerAsOf, grants, assessments: infrastructure.assessments, runs };
}

export async function fetchAudit(orgId: string, signal: AbortSignal) {
  const entries: AuditEntry[] = [];
  let cursor: string | null = null;
  do {
    const path: string = cursor ? "/audit?cursor=" + encodeURIComponent(cursor) : "/audit";
    const page: { entries: AuditEntry[]; nextCursor: string | null } = await accountApi(path, undefined, "GET", orgId, signal);
    entries.push(...page.entries);
    cursor = page.nextCursor;
  } while (cursor);
  return entries;
}

export async function exportAudit(orgId: string, filters: Record<string, string>) {
  return fetchCsv("/audit/export", orgId, filters);
}

export async function exportCompliance(orgId: string) {
  return fetchCsv("/compliance/export", orgId, {});
}

async function fetchCsv(path: string, orgId: string, input: object) {
  const response = await fetch("/api/v1" + path, {
    method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000),
    headers: { "Content-Type": "application/json", "X-AssetLink-Workspace": orgId },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error?.message ?? "Could not download the CSV.");
  }
  if (!response.headers.get("Content-Type")?.includes("text/csv")) throw new Error("The server did not return a CSV.");
  return response.blob();
}
