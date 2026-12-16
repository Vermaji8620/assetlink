import type { Grant } from "@/types";
import { accountApi } from "./accountApi";
import type { Asset, AuditEntry } from "@/types";

export interface CsvAssetRow {
  row: number;
  cells: string[];
}

export interface CsvAssetResult {
  row: number;
  error: string | null;
}

interface AssetPage {
  assets: Asset[];
  audit: AuditEntry[];
  nextCursor: string | null;
  asOf: string;
}

export async function fetchRegister(orgId: string, signal?: AbortSignal) {
  let cursor: string | null = null;
  let asOf = "";
  const assets: Asset[] = [];
  const audit: AuditEntry[] = [];
  do {
    const path: string = cursor ? "/assets?cursor=" + encodeURIComponent(cursor) : "/assets";
    const page: AssetPage = await accountApi(path, undefined, "GET", orgId, signal);
    if (!asOf) asOf = page.asOf;
    assets.push(...page.assets);
    audit.push(...page.audit);
    cursor = page.nextCursor;
  } while (cursor);
  return { assets, audit, registerAsOf: asOf };
}

export function previewCsv(orgId: string, rows: CsvAssetRow[]) {
  return accountApi<{ results: CsvAssetResult[] }>("/assets/import/preview", { rows }, "POST", orgId);
}

export function commitCsv(orgId: string, rows: CsvAssetRow[], operationId: string) {
  return accountApi<{ assets: Asset[]; results: CsvAssetResult[] }>("/assets/import", { rows, operationId }, "POST", orgId);
}

export interface AssetSearchResults {
  assets: Pick<Asset, "id" | "name" | "department" | "category">[];
  grants: Pick<Grant, "id" | "name" | "funder">[];
  departments: { name: string; count: number }[];
}

export function searchAssets(orgId: string, query: string, signal: AbortSignal) {
  return accountApi<AssetSearchResults>("/search?q=" + encodeURIComponent(query), undefined, "GET", orgId, signal);
}
