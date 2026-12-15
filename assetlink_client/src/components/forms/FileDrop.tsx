"use client";

import { useRef, useState } from "react";
import { FileText, UploadCloud, X } from "@/components/icons";
import type { AssetDocument } from "@/types";
import { Select } from "@/components/ui";
import { cn, fmtBytes, nowISO } from "@/utils/format";

const KINDS: AssetDocument["kind"][] = ["Purchase Invoice", "Asset Photograph", "Acquisition Agreement", "Inspection Report", "Grant Document", "Other"];

function guessKind(name: string): AssetDocument["kind"] {
  const n = name.toLowerCase();
  if (/\.(jpe?g|png|webp|heic)$/.test(n)) return "Asset Photograph";
  if (n.includes("invoice")) return "Purchase Invoice";
  if (n.includes("inspect")) return "Inspection Report";
  if (n.includes("grant") || n.includes("award")) return "Grant Document";
  if (n.includes("agreement") || n.includes("contract")) return "Acquisition Agreement";
  return "Other";
}

/**
 * Simulated upload: the file is read for its name and size only and never leaves the browser.
 * A real integration would POST to a document storage endpoint.
 */
export function FileDrop({ value, onChange, uploadedBy, compact }: { value: AssetDocument[]; onChange: (d: AssetDocument[]) => void; uploadedBy: string; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<Record<string, number>>({});

  const add = (files: FileList | null) => {
    if (!files) return;
    const docs: AssetDocument[] = Array.from(files).map((f) => ({ id: `DOC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: f.name, kind: guessKind(f.name), size: f.size, uploadedAt: nowISO(), uploadedBy }));
    docs.forEach((d) => {
      let p = 0;
      const t = setInterval(() => {
        p += 25;
        setProgress((x) => ({ ...x, [d.id]: p }));
        if (p >= 100) clearInterval(t);
      }, 120);
    });
    onChange([...value, ...docs]);
  };

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={cn("flex flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition-colors", compact ? "px-4 py-5" : "px-6 py-8", drag ? "border-brand-400 bg-brand-50" : "border-line-strong bg-canvas/50")}>
        <UploadCloud className="h-6 w-6 text-brand-500" aria-hidden />
        <p className="mt-2 text-[13.5px] text-ink-700">
          Drag files here or{" "}
          <button type="button" className="font-medium text-brand-600 hover:underline" onClick={() => input.current?.click()}>browse</button>
        </p>
        <p className="text-[12px] text-ink-500 mt-1">Invoices, photographs, agreements, inspection reports, grant documents. PDF, JPG, PNG, XLSX · up to 25 MB each.</p>
        <input ref={input} type="file" multiple className="sr-only" aria-label="Choose files to attach" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      {value.length > 0 && (
        <ul className="mt-3 space-y-2">
          {value.map((d) => (
            <li key={d.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2">
              <FileText className="h-4 w-4 text-brand-500 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] text-ink-900">{d.name}</div>
                {(progress[d.id] ?? 100) < 100 ? (
                  <div className="mt-1 h-1 rounded bg-line overflow-hidden"><div className="h-full bg-brand-500 transition-all" style={{ width: `${progress[d.id]}%` }} /></div>
                ) : (
                  <div className="text-[12px] text-ink-500">{fmtBytes(d.size)} · Uploaded</div>
                )}
              </div>
              <div className="w-44 hidden sm:block">
                <Select aria-label={`Document type for ${d.name}`} className="h-8 text-[12.5px]" value={d.kind} onChange={(e) => onChange(value.map((x) => (x.id === d.id ? { ...x, kind: e.target.value as AssetDocument["kind"] } : x)))}>
                  {KINDS.map((k) => <option key={k}>{k}</option>)}
                </Select>
              </div>
              <button type="button" aria-label={`Remove ${d.name}`} className="text-ink-400 hover:text-danger-600" onClick={() => onChange(value.filter((x) => x.id !== d.id))}><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
