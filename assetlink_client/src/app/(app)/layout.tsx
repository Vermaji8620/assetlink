"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SessionProvider, useStore } from "@/context/AppStore";
import { AppShell } from "@/components/layout/AppShell";

/** Protected frontend routes: redirect to sign-in without a (simulated) session. */
export default function ProtectedLayout({ children }: { children: ReactNode }) {
  const { state } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const hadSession = useRef(!!state.session);
  useEffect(() => {
    if (state.session) { hadSession.current = true; return; }
    // Explicit sign-out (or simulated timeout) navigates on its own; only deep links get a return path.
    if (!hadSession.current) router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
  }, [state.session, router, pathname]);
  if (!state.session) return null;
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
