"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, UploadCloud } from "@/components/icons";
import { Alert, Button, Modal } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { useApp } from "@/context/AppStore";
import { nextAssetId } from "@/lib/ids";
import { previewCsv, type CsvAssetRow } from "@/services/assetApi";
import { downloadCSV } from "@/utils/export";
import { fmtUSD, parseDate } from "@/utils/format";
import type { Asset, AssetCategory, DepreciationMethod } from "@/types";

const HEADERS = ["Asset Name", "Category", "Department", "Acquisition Date (YYYY-MM-DD)", "Acquisition Cost", "Salvage Value", "Useful Life (years)", "Depreciation Method", "Location"];
const CATS: AssetCategory[] = ["Infrastructure", "Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"];
const METHODS: DepreciationMethod[] = ["Straight-Line", "Declining Balance", "Units of Production", "Modified Approach", "Non-Depreciable"];

interface Parsed { row: number; values: Partial<Asset>; errors: string[] }

function parseCSV(text: string): CsvAssetRow[] {
  const rows: CsvAssetRow[] = [];
  let cells: string[] = [];
  let field = "";
  let quoted = false;
  let afterQuote = false;
  let line = 1;
  let row = 1;
  const pushCell = () => { cells.push(field); field = ""; afterQuote = false; };
  const pushRow = () => {
    pushCell();
    if (cells.some((cell) => cell.trim())) rows.push({ row, cells });
    cells = [];
    row = line;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; afterQuote = true; }
      else {
        field += char;
        if (char === "\n" || (char === "\r" && text[i + 1] !== "\n")) line++;
      }
    } else if (char === ",") pushCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      line++;
      pushRow();
    } else if (afterQuote) {
      if (char !== " " && char !== "\t") throw new Error("Unexpected text after a quoted field on row " + row + ".");
    } else if (char === '"') {
      if (field.trim()) throw new Error("Unexpected quote on row " + row + ".");
      quoted = true;
      field = "";
    } else field += char;
  }
  if (quoted) throw new Error("Unclosed quoted field on row " + row + ".");
  if (field || cells.length) pushRow();
  return rows;
}

export function ImportAssetsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, actions, user, state } = useApp();
  const toast = useToast();
  const [parsed, setParsed] = useState<Parsed[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [committed, setCommitted] = useState(false);
  const [validating, setValidating] = useState(false);
  const [error, setError] = useState("");
  const upload = useRef<{ rows: CsvAssetRow[]; operationId: string } | null>(null);
  const selection = useRef(0);
  const reset = () => { selection.current++; upload.current = null; setParsed(null); setFileName(""); setError(""); setValidating(false); setCommitted(false); };
  const close = () => { if (!loading) { reset(); onClose(); } };

  const template = () =>
    downloadCSV("assetlink_import_template.csv", HEADERS, [
      ["Snow Blower Attachment", data.org.categories[0] ?? "Machinery and Equipment", data.org.departments[0] ?? "Public Works", "2026-11-03", 18500, 1000, 8, "Straight-Line", "Public Works Yard"],
      ["Records Scanner", data.org.categories[1] ?? data.org.categories[0] ?? "Technology Assets", data.org.departments[1] ?? data.org.departments[0] ?? "Administration", "2026-10-15", 9200, 0, 5, "Straight-Line", "City Hall"],
    ]);

  const onFile = async (file: File) => {
    const attempt = ++selection.current;
    setError("");
    setFileName(file.name);
    upload.current = null;
    setValidating(true);
    try {
      if (file.size > 256_000) throw new Error("Choose a CSV under 256 KB.");
      const rows = parseCSV(await file.text());
      const body = rows[0]?.cells[0]?.trim().toLowerCase() === "asset name" ? rows.slice(1) : rows;
      if (!body.length || body.length > 100) throw new Error("Choose a CSV with 1 to 100 data rows.");
      const result = state.live ? await previewCsv(data.org.id, body) : null;
      if (attempt !== selection.current) return;
      upload.current = { rows: body, operationId: crypto.randomUUID() };
      const errorsByRow = new Map(result?.results.map(({ row, error }) => [row, error]));
      setParsed(body.map(({ row, cells }) => {
        const [name, category, department, date, cost, salvage, life, method, location] = Array.from({ length: 9 }, (_, i) => cells[i]?.trim() ?? "");
        const errors: string[] = [];
        if (state.live) {
          const message = errorsByRow.get(row);
          if (message) errors.push(message);
        } else {
          if (cells.length !== 9) errors.push("Expected 9 columns");
          if (!name) errors.push("Missing name");
          if (!CATS.includes(category as AssetCategory)) errors.push("Unknown category");
          if (!data.org.departments.includes(department)) errors.push("Unknown department");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(parseDate(date).getTime())) errors.push("Invalid date");
          if (!(Number(cost) > 0)) errors.push("Invalid cost");
          if (!METHODS.includes(method as DepreciationMethod)) errors.push("Unknown method");
        }
        return { row, errors, values: { name, category: category as AssetCategory, department, acquisitionDate: date, inServiceDate: date, acquisitionCost: Number(cost), salvageValue: Number(salvage) || 0, usefulLifeYears: Number(life) || null, method: method as DepreciationMethod, location } };
      }));
    } catch (cause) {
      if (attempt === selection.current) setError(cause instanceof Error ? cause.message : "Could not read the CSV.");
    } finally {
      if (attempt === selection.current) setValidating(false);
    }
  };

  const valid = parsed?.filter((row) => !row.errors.length) ?? [];
  const doImport = async () => {
    if (loading || !upload.current) return;
    setLoading(true);
    setError("");
    try {
      let count: number;
      if (state.live) {
        const result = await actions.importAssets(upload.current.rows, upload.current.operationId);
        const errorsByRow = new Map(result.results.map(({ row, error }) => [row, error]));
        setParsed((current) => current?.map((item) => {
          const error = errorsByRow.get(item.row);
          return { ...item, errors: error ? [error] : [] };
        }) ?? null);
        count = result.assets.length;
        if (result.results.some((row) => row.error)) {
          toast.success("CSV processed", count + " imported, " + (result.results.length - count) + " skipped.");
          setCommitted(true);
          return;
        }
      } else {
        const taken: string[] = [];
        for (const row of valid) {
          const id = nextAssetId(data, parseDate(row.values.acquisitionDate!).getFullYear(), taken);
          taken.push(id);
          const asset: Asset = {
            id, description: "Imported from CSV.", responsible: user.firstName + " " + user.lastName, serialNumber: "", condition: "Good",
            status: row.values.usefulLifeYears || !["Straight-Line", "Declining Balance", "Units of Production"].includes(row.values.method!) ? "Active" : "Under Review",
            additionalCosts: 0, fundingSource: "General Fund", depreciatedThrough: "", documents: [], createdAt: "", updatedAt: "",
            ...(row.values as Required<Pick<Asset, "name" | "category" | "department" | "acquisitionDate" | "inServiceDate" | "acquisitionCost" | "salvageValue" | "usefulLifeYears" | "method" | "location">>),
          };
          await actions.saveAsset(asset, true);
        }
        count = valid.length;
      }
      toast.success(count + (count === 1 ? " asset imported" : " assets imported"));
      reset();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import the CSV. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Import Assets" description="Upload a CSV using the AssetLink template. Rows are validated before import." size="lg"
      footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button disabled={!valid.length || validating || committed} loading={loading} onClick={doImport}>Import {valid.length || ""} asset{valid.length === 1 ? "" : "s"}</Button></>}>
      {error && <div className="mb-4"><Alert tone="red">{error}</Alert></div>}
      {validating && <p className="mb-4 text-sm text-ink-500" role="status">Validating CSV…</p>}
      {!parsed ? (
        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-line-strong bg-canvas/50 px-6 py-10 text-center cursor-pointer hover:border-brand-300">
            <UploadCloud className="h-7 w-7 text-brand-500" aria-hidden />
            <span className="mt-2 text-[14px] font-medium text-ink-900">Choose a CSV file (up to 100 rows)</span>
            <span className="text-[12.5px] text-ink-500 mt-1">Columns: {HEADERS.join(", ")}</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void onFile(file);
            }} />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
            <div className="flex items-center gap-3 text-[13.5px]"><FileSpreadsheet className="h-5 w-5 text-brand-500" /> Start from the template with two example rows.</div>
            <Button variant="secondary" size="sm" icon={<Download className="h-4 w-4" />} onClick={template}>Download template</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-[13.5px]">
            <span><span className="font-medium">{fileName}</span> · {parsed.length} rows · <span className="text-success-700">{valid.length} valid</span>{parsed.length - valid.length > 0 && <span className="text-danger-700"> · {parsed.length - valid.length} with errors</span>}</span>
            <button className="font-medium text-brand-600 hover:underline" onClick={reset} disabled={loading}>Choose another file</button>
          </div>
          {parsed.length - valid.length > 0 && <Alert tone="amber">{committed ? "Rows with errors were skipped. Correct them before importing again." : "Rows with errors will be skipped. Categories, departments and methods must match your workspace configuration."}</Alert>}
          <div className="table-scroll max-h-72 rounded-xl border border-line" role="region" aria-label="Asset import preview" tabIndex={0}>
            <table className="w-full">
              <thead><tr><th className="th">Row</th><th className="th">Asset</th><th className="th">Category</th><th className="th text-right">Cost</th><th className="th">Validation</th></tr></thead>
              <tbody>
                {parsed.map((p) => (
                  <tr key={p.row}>
                    <td className="td">{p.row}</td>
                    <td className="td">{p.values.name || "—"}</td>
                    <td className="td">{p.values.category}</td>
                    <td className="td text-right tabular">{p.values.acquisitionCost ? fmtUSD(p.values.acquisitionCost) : "—"}</td>
                    <td className="td">{p.errors.length ? <span className="text-danger-700">{p.errors.join(", ")}</span> : <span className="text-success-700">{committed ? "Imported" : "Ready"}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}
