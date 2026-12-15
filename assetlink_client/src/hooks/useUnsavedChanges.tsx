"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui";

/**
 * Warns before leaving a form with unsaved changes: browser refresh/close (beforeunload)
 * and in-app link clicks (intercepted in the capture phase).
 */
export function useUnsavedChanges(dirty: boolean) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target === "_blank" || e.metaKey || e.ctrlKey || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("http")) return;
      e.preventDefault();
      e.stopPropagation();
      setPending(href);
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", before); document.removeEventListener("click", click, true); };
  }, [dirty]);

  const confirmLeave = useCallback((href: string) => { if (dirty) setPending(href); else router.push(href); }, [dirty, router]);

  const dialog = (
    <ConfirmDialog open={!!pending} onClose={() => setPending(null)} tone="danger" confirmLabel="Discard changes" title="Discard unsaved changes?"
      body="You have changes that haven’t been saved. If you leave this page, they will be lost."
      onConfirm={() => { const h = pending!; setPending(null); router.push(h); }} />
  );
  return { dialog, confirmLeave };
}
