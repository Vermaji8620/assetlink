"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Clock, FileQuestion, ShieldOff } from "@/components/icons";
import { Button } from "@/components/ui";
import { Logo } from "@/components/layout/PageHeader";
import { AssetSkyline, BlueprintGrid } from "@/components/brand/AssetSkyline";
import { useApp } from "@/context/AppStore";
import type { Permission } from "@/lib/permissions";

function SystemFrame({ icon, code, title, body, actions, full = true }: { icon: ReactNode; code?: string; title: string; body: string; actions: ReactNode; full?: boolean }) {
  return (
    <div className={full ? "relative min-h-screen overflow-hidden auth-atmosphere flex flex-col" : "py-16"}>
      {full && <><BlueprintGrid /><div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0"><AssetSkyline className="w-full h-auto opacity-90" /></div></>}
      {full && <div className="relative px-6 py-5"><Link href="/"><Logo /></Link></div>}
      <div className="relative flex-1 grid place-items-center px-6 pb-40">
        <div className="card max-w-md w-full p-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-500">{icon}</div>
          {code && <div className="mt-4 text-[12.5px] font-medium uppercase tracking-wide text-brand-600">{code}</div>}
          <h1 className="mt-1 text-[20px] font-semibold">{title}</h1>
          <p className="mt-2 text-[14px] text-ink-500">{body}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">{actions}</div>
        </div>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <SystemFrame icon={<FileQuestion className="h-5 w-5" />} code="404 · Not found" title="We couldn’t find that page"
      body="The page or record you’re looking for doesn’t exist in this workspace, or it may have been moved."
      actions={<><Button href="/dashboard">Go to Overview</Button><Button variant="secondary" href="/assets">Asset Register</Button></>} />
  );
}

export function SessionExpiredPage() {
  return (
    <SystemFrame icon={<Clock className="h-5 w-5" />} code="Session expired" title="Your session has timed out"
      body="For security, you were signed out after a period of inactivity. Your work has been saved."
      actions={<Button href="/sign-in">Sign in again</Button>} />
  );
}

export function AccessDeniedPage({ inline }: { inline?: boolean }) {
  return (
    <SystemFrame full={!inline} icon={<ShieldOff className="h-5 w-5" />} code="403 · Access denied" title="You don’t have access to this area"
      body="Your current role doesn’t include permission for this page. Ask an organization administrator for access."
      actions={<><Button href="/dashboard">Back to Overview</Button><Button variant="secondary" href="/profile">View my role</Button></>} />
  );
}

/** Renders children only when the demo role has the permission. */
export function RequirePermission({ perm, children }: { perm: Permission; children: ReactNode }) {
  const { can } = useApp();
  if (!can(perm)) return <AccessDeniedPage inline />;
  return <>{children}</>;
}

/** Inline not-found used inside the shell for unknown record IDs. */
export function RecordNotFound({ kind, back }: { kind: string; back: string }) {
  return (
    <SystemFrame full={false} icon={<FileQuestion className="h-5 w-5" />} code="404" title={`${kind} not found`}
      body={`This ${kind.toLowerCase()} doesn’t exist in the current organization’s workspace. If you switched organizations, it may belong to another workspace.`}
      actions={<Button href={back}>Back</Button>} />
  );
}
