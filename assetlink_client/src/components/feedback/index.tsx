"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, AlertTriangle, Info, X, XCircle } from "@/components/icons";
import { Badge } from "@/components/ui";
import type { AssetStatus, DispositionStatus, GrantStatus, ReviewStatus } from "@/types";
import { cn } from "@/utils/format";

// ---------------- Toasts ----------------
type ToastTone = "success" | "error" | "info" | "warning";
interface Toast { id: number; title: string; body?: string; tone: ToastTone }
const ToastCtx = createContext<(t: Omit<Toast, "id">) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x, { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[60] mx-auto flex max-h-[min(45dvh,24rem)] w-auto max-w-[380px] flex-col-reverse gap-2 overflow-y-auto sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[min(92vw,380px)] sm:flex-col" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => {
          const Icon = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle }[t.tone];
          const c = { success: "text-success-600", error: "text-danger-600", info: "text-brand-500", warning: "text-warning-600" }[t.tone];
          return (
            <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className="flex shrink-0 gap-3 break-words rounded-xl border border-line bg-surface p-3.5 shadow-pop animate-slideUp">
              <Icon className={cn("h-5 w-5 shrink-0", c)} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-ink-900">{t.title}</div>
                {t.body && <div className="text-[13px] text-ink-500 mt-0.5">{t.body}</div>}
              </div>
              <button aria-label="Dismiss notification" className="text-ink-400 hover:text-ink-900" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
export function useToast() {
  const push = useContext(ToastCtx);
  return {
    success: (title: string, body?: string) => push({ title, body, tone: "success" }),
    error: (title: string, body?: string) => push({ title, body, tone: "error" }),
    info: (title: string, body?: string) => push({ title, body, tone: "info" }),
    warning: (title: string, body?: string) => push({ title, body, tone: "warning" }),
  };
}

// ---------------- Status badges (text + color, never color alone) ----------------
export function AssetStatusBadge({ status, fully }: { status: AssetStatus; fully?: boolean }) {
  if (fully && status === "Active") return <Badge tone="neutral" dot>Fully Depreciated</Badge>;
  const t = { Active: "green", "Under Review": "amber", "Pending Disposition": "blue", Disposed: "neutral", Draft: "neutral" } as const;
  return <Badge tone={t[status]} dot>{status}</Badge>;
}
export function ReviewBadge({ status }: { status: ReviewStatus }) {
  const t = { Reviewed: "green", "Requires Attention": "red", "Pending Review": "amber", "Not Applicable": "neutral" } as const;
  return <Badge tone={t[status]} dot>{status}</Badge>;
}
export function DispositionBadge({ status }: { status: DispositionStatus }) {
  const t = { Draft: "neutral", "Pending Review": "amber", Approved: "blue", Completed: "green", Rejected: "red" } as const;
  return <Badge tone={t[status]} dot>{status}</Badge>;
}
export function GrantBadge({ status }: { status: GrantStatus }) {
  const t = { Active: "green", Closed: "neutral", Pending: "amber" } as const;
  return <Badge tone={t[status]} dot>{status}</Badge>;
}
export function SeverityBadge({ s }: { s: "High" | "Medium" | "Low" }) {
  return <Badge tone={s === "High" ? "red" : s === "Medium" ? "amber" : "neutral"}>{s}</Badge>;
}
