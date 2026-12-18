"use client";

import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";
import { cn } from "@/utils/format";

function Block({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden style={style} className={cn("animate-pulse rounded-lg bg-ink-200/70 dark:bg-ink-700/60", className)} />;
}

function StatCards({ count = 4 }: { count?: number }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: count }, (_, i) => <div key={i} className="card p-4"><Block className="h-3 w-20" /><Block className="mt-3 h-7 w-28" /><Block className="mt-2 h-3 w-32" /></div>)}</div>;
}

function TableShape({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return <div className="card overflow-hidden"><div className="flex gap-4 border-b border-line bg-canvas/60 px-4 py-3">{Array.from({ length: cols }, (_, i) => <Block key={i} className="h-3 flex-1" />)}</div>{Array.from({ length: rows }, (_, row) => <div key={row} className="flex items-center gap-4 border-b border-line px-4 py-4 last:border-0">{Array.from({ length: cols }, (_, col) => <Block key={col} className={cn("h-4 flex-1", col === 0 ? "max-w-40" : "max-w-28")} />)}</div>)}</div>;
}

function FormShape() {
  return <div className="card grid gap-5 p-5 sm:grid-cols-2 sm:p-6">{Array.from({ length: 8 }, (_, i) => <div key={i} className={i === 7 ? "sm:col-span-2" : ""}><Block className="mb-2 h-3 w-28" /><Block className={i === 7 ? "h-28 w-full" : "h-11 w-full"} /></div>)}</div>;
}

function ListShape() {
  return <div className="card divide-y divide-line overflow-hidden">{Array.from({ length: 6 }, (_, i) => <div key={i} className="flex items-start gap-4 p-4"><Block className="h-10 w-10 shrink-0 rounded-xl" /><div className="min-w-0 flex-1 space-y-2"><Block className="h-4 w-48 max-w-full" /><Block className="h-3 w-80 max-w-full" /><Block className="h-3 w-28" /></div></div>)}</div>;
}

function ChartShape({ className }: { className?: string }) {
  return <div className={cn("card flex h-64 items-end gap-3 overflow-hidden p-5", className)}>{[38, 58, 45, 74, 62, 88, 69, 96, 78, 55, 83, 68].map((height, i) => <Block key={i} style={{ height: `${height}%` }} className="flex-1 rounded-t-md rounded-b-none" />)}</div>;
}

function TitleShape() {
  return <div className="mb-6"><Block className="h-7 w-56" /><Block className="mt-2 h-4 w-80 max-w-full" /></div>;
}

function WorkspaceSkeleton({ pathname }: { pathname: string }) {
  const isDetailRoute = (section: string) => {
    const segments = pathname.split("/").filter(Boolean);
    return segments[0] === section && segments.length >= 2 && segments[1] !== "new";
  };
  const table = pathname === "/assets" || pathname === "/grants" || pathname === "/users" || pathname === "/audit" || pathname === "/dispositions";
  const detail = isDetailRoute("assets") || isDetailRoute("grants") || isDetailRoute("infrastructure");
  const form = pathname === "/assets/new" || (pathname.startsWith("/assets/") && pathname.endsWith("/edit"));
  const reporting = pathname.startsWith("/depreciation") || pathname === "/reports";
  return <main className="mx-auto max-w-[1480px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8" aria-label="Loading page" aria-busy="true"><TitleShape />{form ? <FormShape /> : detail ? <><StatCards count={3} /><div className="grid gap-6 lg:grid-cols-2"><ChartShape /><div className="card space-y-4 p-5">{Array.from({ length: 6 }, (_, i) => <Block key={i} className="h-10 w-full" />)}</div></div></> : reporting ? <><StatCards count={3} /><div className="grid gap-6 lg:grid-cols-2"><ChartShape /><ChartShape /></div><TableShape rows={5} /></> : table ? <><StatCards count={4} /><TableShape /></> : pathname === "/dashboard" ? <><div className="card h-48 animate-pulse bg-ink-200/50 dark:bg-ink-700/40" /><StatCards /><div className="grid gap-6 lg:grid-cols-2"><ChartShape /><ChartShape /><TableShape rows={4} /></div></> : pathname === "/notifications" ? <ListShape /> : <><StatCards count={3} /><div className="grid gap-6 lg:grid-cols-2"><div className="card space-y-4 p-5">{Array.from({ length: 5 }, (_, i) => <Block key={i} className="h-12 w-full" />)}</div><TableShape rows={5} cols={4} /></div></>}</main>;
}

export function PageSkeleton() {
  const pathname = usePathname();
  return <WorkspaceSkeleton pathname={pathname} />;
}

export function WorkspaceLoadingSkeleton() {
  return <PageSkeleton />;
}

export function AuthPageSkeleton() {
  return <main className="flex min-h-screen items-center justify-center px-4 py-10" aria-label="Loading page" aria-busy="true"><div className="card w-full max-w-md space-y-5 p-6 sm:p-8"><Block className="mx-auto h-10 w-10 rounded-xl" /><Block className="mx-auto h-7 w-48" /><Block className="mx-auto h-4 w-64 max-w-full" /><div className="space-y-4 pt-3"><Block className="h-4 w-24" /><Block className="h-11 w-full" /><Block className="h-4 w-24" /><Block className="h-11 w-full" /><Block className="h-11 w-full" /></div></div></main>;
}
