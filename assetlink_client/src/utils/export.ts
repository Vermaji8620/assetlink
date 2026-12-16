"use client";

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export function downloadBlob(content: BlobPart, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const esc = (v: unknown) => {
  const raw = v === null || v === undefined ? "" : String(v);
  const formula = typeof v === "string" && /^[\s\uFEFF]*[=+@－＋＝＠-]/u.test(raw)
    && !/^[+-]?\d+(?:\.\d+)?$/.test(raw);
  const s = formula ? "\t" + raw : raw;
  return formula || /[";,\r\n\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCSV(headers: string[], rows: (string | number | null | undefined)[][]) {
  return [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  downloadBlob("﻿" + toCSV(headers, rows), filename, "text/csv;charset=utf-8");
}

export interface PdfSection {
  heading?: string;
  paragraphs?: string[];
  table?: { head: string[]; body: (string | number)[][]; foot?: (string | number)[]; rightAlignFrom?: number };
  keyValues?: [string, string][];
}

/** Builds a branded, paginated PDF from structured sections. */
export function buildPdf(opts: { org: string; title: string; subtitle: string; sections: PdfSection[]; landscape?: boolean; generatedBy: string }) {
  const doc = new jsPDF({ orientation: opts.landscape ? "landscape" : "portrait", unit: "pt", format: "letter" });
  const W = doc.internal.pageSize.getWidth();
  const M = 48;
  const blue: [number, number, number] = [47, 94, 240];
  doc.setLineCap("butt");

  // Header
  // AssetLink mark (scaled from the 32-unit SVG): tile, "A" legs, link crossbar, apex dot
  const k = 22 / 32, ox = M, oy = 40;
  doc.setFillColor(...blue);
  doc.roundedRect(ox, oy, 22, 22, 6, 6, "F");
  doc.setDrawColor(255, 255, 255); doc.setLineWidth(2.6 * k); doc.setLineCap("round"); doc.setLineJoin("round");
  doc.lines([[7.4 * k, -16.6 * k], [7.4 * k, 16.6 * k]], ox + 8.6 * k, oy + 24.2 * k, [1, 1], "S");
  doc.setDrawColor(159, 208, 255); doc.setLineWidth(2.2 * k);
  doc.roundedRect(ox + 10.2 * k, oy + 15.6 * k, 11.6 * k, 5.4 * k, 2.7 * k, 2.7 * k, "S");
  doc.setFillColor(159, 208, 255); doc.circle(ox + 16 * k, oy + 7.6 * k, 1.7 * k, "F");
  doc.setTextColor(21, 26, 45);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Asset", M + 30, 55);
  doc.setTextColor(...blue);
  doc.text("Link", M + 30 + doc.getTextWidth("Asset"), 55);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(94, 101, 128);
  doc.text("UNAUDITED — FOR INTERNAL REVIEW", W - M, 55, { align: "right" });

  doc.setTextColor(21, 26, 45);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(opts.org.toUpperCase(), M, 92);
  doc.setFontSize(18);
  doc.text(opts.title, M, 114);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(94, 101, 128);
  doc.text(opts.subtitle, M, 132);
  doc.setDrawColor(230, 233, 240);
  doc.line(M, 146, W - M, 146);

  let y = 168;
  for (const s of opts.sections) {
    if (y > doc.internal.pageSize.getHeight() - 120) { doc.addPage(); y = 60; }
    if (s.heading) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11.5);
      doc.setTextColor(21, 26, 45);
      doc.text(s.heading, M, y);
      y += 16;
    }
    if (s.keyValues) {
      doc.setFontSize(9.5);
      const colW = (W - 2 * M) / 2;
      s.keyValues.forEach(([k, v], i) => {
        const x = M + (i % 2) * colW;
        if (i % 2 === 0 && i > 0) y += 28;
        doc.setFont("helvetica", "normal"); doc.setTextColor(94, 101, 128); doc.text(k, x, y);
        doc.setFont("helvetica", "bold"); doc.setTextColor(21, 26, 45); doc.text(String(v), x, y + 13);
      });
      y += 40;
    }
    if (s.paragraphs) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(52, 59, 82);
      for (const p of s.paragraphs) {
        const lines = doc.splitTextToSize(p, W - 2 * M);
        if (y + lines.length * 12 > doc.internal.pageSize.getHeight() - 60) { doc.addPage(); y = 60; }
        doc.text(lines, M, y);
        y += lines.length * 12 + 8;
      }
    }
    if (s.table) {
      const ra = s.table.rightAlignFrom ?? 1;
      const colStyles: Record<number, { halign: "right" }> = {};
      s.table.head.forEach((_, i) => { if (i >= ra) colStyles[i] = { halign: "right" }; });
      autoTable(doc, {
        startY: y,
        head: [s.table.head],
        body: s.table.body,
        foot: s.table.foot ? [s.table.foot] : undefined,
        margin: { left: M, right: M },
        styles: { font: "helvetica", fontSize: 8.5, cellPadding: 5, textColor: [52, 59, 82], lineColor: [230, 233, 240], lineWidth: 0.5 },
        headStyles: { fillColor: [238, 243, 255], textColor: [26, 57, 179], fontStyle: "bold" },
        footStyles: { fillColor: [246, 248, 251], textColor: [21, 26, 45], fontStyle: "bold" },
        columnStyles: colStyles,
        didParseCell: (d) => { if ((d.section === "head" || d.section === "foot") && d.column.index >= ra) d.cell.styles.halign = "right"; },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;
    }
  }

  // Footer with page numbers on every page
  const pages = doc.getNumberOfPages();
  const H = doc.internal.pageSize.getHeight();
  const stamp = new Date().toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(124, 131, 155);
    doc.text(`Generated ${stamp} by ${opts.generatedBy} · AssetLink`, M, H - 28);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 28, { align: "right" });
  }
  return doc;
}

export function savePdf(doc: jsPDF, filename: string) {
  doc.save(filename);
}
