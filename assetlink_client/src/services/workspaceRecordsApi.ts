import { accountApi } from "./accountApi";
import type { Asset, AssetDocument, ComplianceItem, ConditionAssessment, DepreciationRun, Disposition, Grant } from "@/types";

export async function loadWorkspaceRecords(orgId: string, signal?: AbortSignal) {
  const [grants, infrastructure, runs, dispositions] = await Promise.all([
    accountApi<Grant[]>("/grants", undefined, "GET", orgId, signal),
    accountApi<{ assessments: ConditionAssessment[]; compliance: ComplianceItem[] }>("/infrastructure/assessments", undefined, "GET", orgId, signal),
    accountApi<DepreciationRun[]>("/depreciation/runs", undefined, "GET", orgId, signal),
    accountApi<Disposition[]>("/dispositions", undefined, "GET", orgId, signal),
  ]);
  return { grants, ...infrastructure, runs, dispositions };
}

export interface RecordChanges {
  asset?: Asset;
  grant?: Grant;
  assessment?: ConditionAssessment;
  issue?: ComplianceItem;
  compliance?: ComplianceItem[];
  disposition?: Disposition;
}

export async function uploadDocument(orgId: string, parentType: "asset" | "grant", parentId: string, doc: AssetDocument) {
  if (!doc.file) throw new Error("Select the file to upload again.");
  const extension = /\.([a-z0-9]+)$/i.exec(doc.name)?.[1].toLowerCase();
  const contentTypes: Record<string, string> = {
    pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
  const contentType = extension ? contentTypes[extension] : undefined;
  if (!contentType) throw new Error("Upload a PDF, JPG, PNG or XLSX file.");
  const intent = await accountApi<{ id: string; completed?: boolean }>("/uploads", {
    parentType, parentId, name: doc.name, size: doc.size, kind: doc.kind, operationId: doc.id,
  }, "POST", orgId);
  if (!intent.completed) {
    const chunkSize = 255 * 1024 * 4;
    const chunkCount = Math.ceil(doc.file.size / chunkSize);
    for (let index = 0; index < chunkCount; index++) {
      const uploaded = await fetch("/api/v1/uploads/" + encodeURIComponent(intent.id) + "/content", {
        method: "PUT", credentials: "same-origin", cache: "no-store", body: doc.file.slice(index * chunkSize, Math.min((index + 1) * chunkSize, doc.file.size)),
        headers: { "Content-Type": "application/octet-stream", "X-AssetLink-Workspace": orgId, "X-Upload-Chunk": String(index) },
        signal: AbortSignal.timeout(120_000),
      });
      if (!uploaded.ok) {
        const result = await uploaded.json().catch(() => ({}));
        throw new Error(result.error?.message ?? "Upload failed for " + doc.name + ". Select the file again and retry.");
      }
    }
  }
  return accountApi<RecordChanges>("/uploads/" + encodeURIComponent(intent.id) + "/complete", {}, "POST", orgId);
}

export async function downloadWorkspaceDocument(orgId: string, docId: string) {
  const blobs: Blob[] = [];
  let filename = "assetlink-document";
  let count = 0;
  for (let index = 0; index < (count || 1); index++) {
    const response = await fetch("/api/v1/documents/" + encodeURIComponent(docId) + "/download?chunk=" + index, {
      method: "GET", credentials: "same-origin", cache: "no-store",
      headers: { "X-AssetLink-Workspace": orgId }, signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error?.message ?? "Could not download this document.");
    }
    if (index === 0) {
      count = Number(response.headers.get("X-Document-Chunk-Count"));
      if (!Number.isInteger(count) || count < 1 || count > 30) throw new Error("The download returned invalid file details.");
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const encodedName = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
      const plainName = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
      filename = plainName || filename;
      if (encodedName) {
        try { filename = decodeURIComponent(encodedName); } catch { /* Keep the safe ASCII filename fallback. */ }
      }
    }
    blobs.push(await response.blob());
  }
  const url = URL.createObjectURL(new Blob(blobs, { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
