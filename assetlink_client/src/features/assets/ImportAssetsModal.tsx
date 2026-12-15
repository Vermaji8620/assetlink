"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, UploadCloud } from "@/components/icons";
import { Alert, Button, Modal } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { useApp } from "@/context/AppStore";
import { nextAssetId } from "@/lib/ids";
import { request } from "@/services/mockApi";
import { downloadCSV } from "@/utils/export";
import { fmtUSD, parseDate } from "@/utils/format";
import type { Asset, AssetCategory, DepreciationMethod } from "@/types";

const HEADERS = ["Asset Name", "Category", "Department", "Acquisition Date (YYYY-MM-DD)", "Acquisition Cost", "Salvage Value", "Useful Life (years)", "Depreciation Method", "Location"];
const CATS: AssetCategory[] = ["Infrastructure", "Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"];
const METHODS: DepreciationMethod[] = ["Straight-Line", "Declining Balance", "Units of Production", "Modified Approach", "Non-Depreciable"];

interface Parsed { row: number; values: Partial<Asset>; errors: string[] }

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c; }
    else if (c === '"') q = true;
    else if (c === ",") { cur.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; cur.push(field); rows.push(cur); cur = []; field = ""; }
    else field += c;
  }
  if (field || cur.length) { cur.push(field); rows.push(cur); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

export function ImportAssetsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, actions, user } = useApp();
  const toast = useToast();
  const [parsed, setParsed] = useState<Parsed[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);

  const reset = () => { setParsed(null); setFileName(""); };
  const close = () => { reset(); onClose(); };

  const template = () =>
    downloadCSV("assetlink_import_template.csv", HEADERS, [
      ["Snow Blower Attachment", "Machinery and Equipment", data.org.departments[0] ?? "Public Works", "2026-11-03", 18500, 1000, 8, "Straight-Line", "Public Works Yard"],
      ["Records Scanner", "Technology Assets", data.org.departments[1] ?? "Administration", "2026-10-15", 9200, 0, 5, "Straight-Line", "City Hall"],
    ]);

  const onFile = async (f: File) => {
    setFileName(f.name);
    const rows = parseCSV(await f.text());
    const body = rows[0]?.[0]?.toLowerCase().includes("asset name") ? rows.slice(1) : rows;
    setParsed(body.map((r, i) => {
      const [name, category, department, date, cost, salvage, life, method, location] = r.map((x) => (x ?? "").trim());
      const errors: string[] = [];
      if (!name) errors.push("Missing name");
      if (!CATS.includes(category as AssetCategory)) errors.push("Unknown category");
      if (!data.org.departments.includes(department)) errors.push("Unknown department");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(parseDate(date).getTime())) errors.push("Invalid date");
      if (!(Number(cost) > 0)) errors.push("Invalid cost");
      if (!METHODS.includes(method as DepreciationMethod)) errors.push("Unknown method");
      return { row: i + 2, errors, values: { name, category: category as AssetCategory, department, acquisitionDate: date, inServiceDate: date, acquisitionCost: Number(cost), salvageValue: Number(salvage) || 0, usefulLifeYears: Number(life) || null, method: method as DepreciationMethod, location: location || "" } };
    }));
  };

  const valid = parsed?.filter((p) => !p.errors.length) ?? [];
  const doImport = async () => {
    setLoading(true);
    await request(() => {
      const taken: string[] = [];
      valid.forEach((p) => {
        const id = nextAssetId(data, parseDate(p.values.acquisitionDate!).getFullYear(), taken);
        taken.push(id);
        const a: Asset = {
          id, description: "Imported from CSV.", responsible: `${user.firstName} ${user.lastName}`, serialNumber: "", condition: "Good",
          status: p.values.usefulLifeYears || !["Straight-Line", "Declining Balance", "Units of Production"].includes(p.values.method!) ? "Active" : "Under Review",
          additionalCosts: 0, fundingSource: "General Fund", depreciatedThrough: "", documents: [], createdAt: "", updatedAt: "",
          ...(p.values as Required<Pick<Asset, "name" | "category" | "department" | "acquisitionDate" | "inServiceDate" | "acquisitionCost" | "salvageValue" | "usefulLifeYears" | "method" | "location">>),
        };
        actions.saveAsset(a, true);
      });
    }, 900);
    setLoading(false);
    toast.success(`${valid.length} asset${valid.length === 1 ? "" : "s"} imported`, "New records appear in the Asset Register and are pending their first depreciation calculation.");
    close();
  };

  return (
    <Modal open={open} onClose={close} title="Import Assets" description="Upload a CSV using the AssetLink template. Rows are validated before import." size="lg"
      footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button disabled={!valid.length} loading={loading} onClick={doImport}>Import {valid.length || ""} asset{valid.length === 1 ? "" : "s"}</Button></>}>
      {!parsed ? (
        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-line-strong bg-canvas/50 px-6 py-10 text-center cursor-pointer hover:border-brand-300">
            <UploadCloud className="h-7 w-7 text-brand-500" aria-hidden />
            <span className="mt-2 text-[14px] font-medium text-ink-900">Choose a CSV file</span>
            <span className="text-[12.5px] text-ink-500 mt-1">Columns: {HEADERS.join(", ")}</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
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
            <button className="font-medium text-brand-600 hover:underline" onClick={reset}>Choose another file</button>
          </div>
          {parsed.length - valid.length > 0 && <Alert tone="amber">Rows with errors will be skipped. Categories, departments and methods must match your workspace configuration.</Alert>}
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
                    <td className="td">{p.errors.length ? <span className="text-danger-700">{p.errors.join(", ")}</span> : <span className="text-success-700">Ready</span>}</td>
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
