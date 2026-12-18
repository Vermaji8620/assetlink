"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell, Building2, Check, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, CircleHelp, FileText, HandCoins, LayoutGrid, LifeBuoy, LogOut,
  Menu, Search, Settings, User as UserIcon, Users, X, ArrowRight, Shuffle,
} from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { searchAssets, type AssetSearchResults } from "@/services/assetApi";
import { NAV, EXTRA_PAGES, breadcrumbs, type NavItem } from "@/features/navigation";
import { REPORTS } from "@/features/reports/catalog";
import { Logo } from "./PageHeader";
import { Avatar, Badge, Button, Dropdown, MenuItem, Modal, Select } from "@/components/ui";
import { ThemeMenuButton } from "@/components/ui/ThemeToggle";
import { motion, PageTransition } from "@/components/motion";
import { GeometricBackdrop } from "@/components/brand/GeometricBackdrop";
import { useToast } from "@/components/feedback";
import { availableFiscalYears, fyLabel } from "@/lib/analytics";
import { cn, fmtRelative } from "@/utils/format";
import type { Role } from "@/types";

const ROLES: Role[] = ["Organization Administrator", "Finance Director", "Asset Manager", "Accountant", "Auditor"];
const SIDEBAR_MIN_WIDTH = 76;
const SIDEBAR_MAX_WIDTH = 260;
const SIDEBAR_COLLAPSED_THRESHOLD = 190;

export function AppShell({ children }: { children: ReactNode }) {
  const { state, actions } = useApp();
  const sidebarWidth = state.sidebarWidth;
  const collapsed = sidebarWidth <= SIDEBAR_COLLAPSED_THRESHOLD;
  const resizingSidebar = useRef(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      if (!resizingSidebar.current) return;
      actions.setSidebarWidth(event.clientX);
    };
    const onPointerUp = () => { resizingSidebar.current = false; };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [actions]);
  useEffect(() => {
    try { document.documentElement.classList.toggle("reduce-motion", localStorage.getItem("assetlink:reduce-motion") === "1"); } catch {}
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <div style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties} className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop">Skip to content</a>
      {/* Desktop sidebar */}
      <aside style={{ width: sidebarWidth }} className="fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface lg:flex">
        <Sidebar collapsed={collapsed} onHelp={() => setHelpOpen(true)} onToggleSidebar={actions.toggleSidebar} />
        <div
          role="separator"
          aria-label="Resize sidebar"
          aria-orientation="vertical"
          aria-valuemin={SIDEBAR_MIN_WIDTH}
          aria-valuemax={SIDEBAR_MAX_WIDTH}
          aria-valuenow={sidebarWidth}
          aria-valuetext={`${sidebarWidth} pixels`}
          tabIndex={0}
          className="absolute inset-y-0 -right-1 z-40 w-2 cursor-col-resize touch-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
          onPointerDown={(event) => {
            event.preventDefault();
            resizingSidebar.current = true;
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") { event.preventDefault(); actions.setSidebarWidth(sidebarWidth - 16); }
            if (event.key === "ArrowRight") { event.preventDefault(); actions.setSidebarWidth(sidebarWidth + 16); }
            if (event.key === "Home") { event.preventDefault(); actions.setSidebarWidth(SIDEBAR_MIN_WIDTH); }
            if (event.key === "End") { event.preventDefault(); actions.setSidebarWidth(SIDEBAR_MAX_WIDTH); }
          }}
        />
      </aside>
      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/45" onClick={() => setMobileOpen(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 w-[280px] bg-surface flex flex-col animate-slideUp" aria-label="Navigation">
            <button aria-label="Close navigation" className="absolute right-3 top-4 text-ink-500" onClick={() => setMobileOpen(false)}><X className="h-5 w-5" /></button>
            <Sidebar collapsed={false} onHelp={() => setHelpOpen(true)} onToggleSidebar={actions.toggleSidebar} />
          </aside>
        </div>
      )}
      <GeometricBackdrop className="left-0 no-print lg:left-[var(--sidebar-width)]" />
      <div className="relative z-[1] lg:pl-[var(--sidebar-width)]">
        <Header onMenu={() => setMobileOpen(true)} onSearch={() => setSearchOpen(true)} onHelp={() => setHelpOpen(true)} />
        <main id="main" className="mx-auto max-w-[1480px] px-4 sm:px-6 lg:px-8 py-6 lg:py-8"><PageTransition id={pathname}>{children}</PageTransition></main>
      </div>
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}

function Sidebar({ collapsed, onHelp, onToggleSidebar }: { collapsed: boolean; onHelp: () => void; onToggleSidebar: () => void }) {
  const { state, org, user, role, can, actions } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const orgs = user.orgIds.map((id) => state.orgs[id]?.org).filter(Boolean);
  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/")) || (href === "/depreciation" && pathname.startsWith("/depreciation"));

  return (
    <>
      <div className={cn("flex items-center h-16 border-b border-line", collapsed ? "justify-center px-0" : "justify-between px-3.5")}>
        <Link href="/dashboard" aria-label="AssetLink home"><Logo compact={collapsed} /></Link>
        <button onClick={onToggleSidebar} className={cn("hidden lg:grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-500 hover:bg-canvas hover:text-ink-900", collapsed && "absolute left-[58px] top-[14px] z-10 rounded-l-none border border-line bg-surface shadow-sm")} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <ChevronsRight className="h-[18px] w-[18px]" /> : <ChevronsLeft className="h-[18px] w-[18px]" />}
        </button>
      </div>
      <div className={cn("px-3 pt-3", collapsed && "px-2")}>
        <Dropdown align="left" width="w-[236px]" trigger={({ toggle, open }) => (
          <button onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label="Switch organization"
            className={cn("flex w-full items-center gap-2.5 rounded-xl border border-line bg-canvas/60 hover:bg-canvas px-2.5 py-2 text-left transition-colors", collapsed && "justify-center px-0 border-0 bg-transparent")}>
            {org.logoUrl ? <img src={org.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover" /> : <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary text-[12px] font-semibold text-white">{org.logoInitials}</span>}
            {!collapsed && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-ink-900">{org.name}</span>
                  <span className="block truncate text-[12px] text-ink-500">{org.department}</span>
                </span>
                <ChevronDown className="h-4 w-4 text-ink-400" />
              </>
            )}
          </button>
        )}>
          {(close) => (
            <>
              <div className="px-2.5 pt-1 pb-2 text-[12px] font-medium uppercase tracking-wide text-ink-400">Organizations</div>
              {orgs.map((o) => (
                <MenuItem key={o.id} onClick={async () => { try { await actions.switchOrg(o.id); close(); toast.success(`Switched to ${o.name}`, `${o.framework} workspace loaded.`); router.push("/dashboard"); } catch (error) { toast.error("Could not switch workspace", error instanceof Error ? error.message : undefined); } }}
                  icon={<span className="grid h-6 w-6 place-items-center rounded-md bg-brand-50 text-[11px] font-semibold text-brand-700">{o.logoInitials}</span>}>
                  <span className="flex-1 min-w-0">
                    <span className="block truncate">{o.name}</span>
                    <span className="block text-[12px] text-ink-500">{o.type === "government" ? "Government" : "Nonprofit"} · {o.framework}</span>
                  </span>
                  {o.id === org.id && <Check className="h-4 w-4 text-brand-500" />}
                </MenuItem>
              ))}
            </>
          )}
        </Dropdown>
      </div>
      <nav className="flex-1 relative overflow-y-auto px-3 py-3" aria-label="Main navigation">
        {NAV.map((g) => {
          const items = g.items.filter((i) => !i.perm || can(i.perm));
          if (!items.length) return null;
          return (
            <div key={g.label} className="mb-4">
              {!collapsed ? <div className="px-3 pb-1.5 text-[12px] font-medium uppercase tracking-wide text-ink-400">{g.label}</div> : <div className="mx-3 mb-2 border-t border-line" />}
              <ul className="space-y-0.5">
                {items.map((i) => {
                  const active = isActive(i.href);
                  const Icon = i.icon;
                  return (
                    <li key={i.href}>
                      <Link href={i.href} title={collapsed ? i.label : undefined} aria-current={active ? "page" : undefined}
                        className={cn("relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors",
                          active ? "text-brand-600" : "text-ink-700 hover:bg-canvas hover:text-ink-900", collapsed && "justify-center px-0")}>
                        {active && <motion.span layoutId={`nav-active-${collapsed ? "c" : "e"}`} className="absolute inset-0 rounded-lg bg-brand-50 ring-1 ring-brand-200/40" transition={{ type: "spring", stiffness: 420, damping: 36 }} aria-hidden />}
                        <Icon className={cn("relative h-[18px] w-[18px] shrink-0", active ? "text-brand-500" : "text-ink-400")} aria-hidden />
                        {!collapsed && <span className="relative truncate">{i.label}</span>}
                        {collapsed && <span className="sr-only">{i.label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className={cn("border-t border-line p-3 space-y-0.5", collapsed && "px-2")}>
        <button onClick={onHelp} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium text-ink-700 hover:bg-canvas", collapsed && "justify-center px-0")}>
          <LifeBuoy className="h-[18px] w-[18px] text-ink-400" aria-hidden />{!collapsed ? "Help & Support" : <span className="sr-only">Help & Support</span>}
        </button>
        <Link href="/profile" className={cn("mt-1 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-canvas", collapsed && "justify-center px-0")}>
          <Avatar name={`${user.firstName} ${user.lastName}`} size="sm" />
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-ink-900">{user.firstName} {user.lastName}</span>
              <span className="block truncate text-[12px] text-ink-500">{role}</span>
            </span>
          )}
        </Link>
      </div>
    </>
  );
}

function Header({ onMenu, onSearch, onHelp }: { onMenu: () => void; onSearch: () => void; onHelp: () => void }) {
  const { data, user, role, fiscalYear, actions, org, can } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const crumbs = breadcrumbs(pathname, (seg) => data.assets.find((a) => a.id === seg)?.name ?? data.grants.find((g) => g.id === seg)?.name);
  const unread = data.notifications.filter((n) => !n.read).length;
  const years = availableFiscalYears(data);

  return (
    <header className="sticky top-0 z-20 h-16 border-b border-line bg-surface/85 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1480px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button className="lg:hidden -ml-1 grid h-9 w-9 place-items-center rounded-full hover:bg-canvas" aria-label="Open navigation" onClick={onMenu}><Menu className="h-5 w-5" /></button>
        <nav aria-label="Breadcrumb" className="hidden md:block min-w-0 flex-1">
          <ol className="flex items-center gap-1.5 text-[13px] text-ink-500 min-w-0">
            <li className="shrink-0"><Link href="/dashboard" className="hover:text-ink-900">{org.shortName}</Link></li>
            {crumbs.map((c, i) => (
              <li key={c.href} className="flex items-center gap-1.5 min-w-0">
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-300" aria-hidden />
                {i === crumbs.length - 1 ? <span className="truncate font-medium text-ink-900" aria-current="page">{c.label}</span> : <Link href={c.href} className="truncate hover:text-ink-900">{c.label}</Link>}
              </li>
            ))}
          </ol>
        </nav>
        <div className="flex-1 md:flex-none" />
        <button onClick={onSearch} className="flex h-9 items-center gap-2 rounded-full border border-line bg-canvas/70 px-3 text-[13px] text-ink-500 hover:border-line-strong hover:bg-surface md:w-64" aria-label="Search (Control or Command K)">
          <Search className="h-4 w-4" aria-hidden />
          <span className="hidden md:inline flex-1 truncate whitespace-nowrap text-left">Search assets, grants…</span>
          <kbd className="hidden md:inline rounded border border-line bg-surface px-1.5 text-[12px] font-medium text-ink-500">⌘K</kbd>
        </button>
        <div className="hidden sm:block w-[128px]">
          <Select aria-label="Fiscal year" className="h-9 rounded-full text-[13px]" value={fiscalYear} onChange={(e) => { actions.setFiscalYear(Number(e.target.value)); toast.info(`Viewing ${fyLabel(Number(e.target.value), org.fiscalYearStartMonth)}`); }}>
            {years.map((y) => <option key={y} value={y}>{fyLabel(y, org.fiscalYearStartMonth)}</option>)}
          </Select>
        </div>
        <Dropdown width="w-[360px]" trigger={({ toggle, open }) => (
          <button onClick={toggle} aria-expanded={open} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="relative grid h-9 w-9 place-items-center rounded-full text-ink-500 hover:bg-canvas hover:text-ink-900">
            <Bell className="h-[18px] w-[18px]" />
            {unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-white">{unread}</span>}
          </button>
        )}>
          {(close) => (
            <div>
              <div className="flex items-center justify-between px-2.5 py-2">
                <span className="text-[14px] font-semibold">Notifications</span>
                <button className="text-[12.5px] font-medium text-brand-600 hover:underline disabled:opacity-40" disabled={!unread} onClick={() => void actions.markAllRead().catch(() => toast.error("Could not mark notifications as read"))}>Mark all as read</button>
              </div>
              <ul className="max-h-[360px] relative overflow-y-auto">
                {data.notifications.slice(0, 6).map((n) => (
                  <li key={n.id}>
                    <button className="flex w-full gap-3 rounded-lg px-2.5 py-2.5 text-left hover:bg-canvas" onClick={() => { void actions.markRead(n.id).catch(() => toast.error("Could not mark notification as read")); close(); if (n.href) router.push(n.href); }}>
                      <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-brand-500")} aria-label={n.read ? "Read" : "Unread"} />
                      <span className="min-w-0">
                        <span className={cn("block text-[13px]", n.read ? "text-ink-700" : "font-semibold text-ink-900")}>{n.title}</span>
                        <span className="block text-[12px] text-ink-500 line-clamp-2">{n.body}</span>
                        <span className="block text-[12px] text-ink-400 mt-0.5">{n.category} · {fmtRelative(n.date)}</span>
                      </span>
                    </button>
                  </li>
                ))}
                {data.notifications.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-ink-500">You&apos;re all caught up.</li>}
              </ul>
              <div className="border-t border-line mt-1 pt-1">
                <MenuItem href="/notifications" onClick={close} icon={<ArrowRight className="h-4 w-4" />}>View all notifications</MenuItem>
              </div>
            </div>
          )}
        </Dropdown>
        <ThemeMenuButton />
        <button onClick={onHelp} aria-label="Help" className="hidden sm:grid h-9 w-9 place-items-center rounded-full text-ink-500 hover:bg-canvas hover:text-ink-900"><CircleHelp className="h-[18px] w-[18px]" /></button>
        <Dropdown width="w-64" trigger={({ toggle, open }) => (
          <button onClick={toggle} aria-expanded={open} aria-label="Account menu" className="flex items-center gap-2 rounded-full p-0.5 pr-2 hover:bg-canvas">
            <Avatar name={`${user.firstName} ${user.lastName}`} size="sm" />
            <ChevronDown className="hidden sm:block h-4 w-4 text-ink-400" />
          </button>
        )}>
          {(close) => (
            <>
              <div className="px-2.5 py-2">
                <div className="text-[13.5px] font-semibold">{user.firstName} {user.lastName}</div>
                <div className="text-[12px] text-ink-500 truncate">{user.email}</div>
                <Badge tone="blue" className="mt-2">{role}</Badge>
              </div>
              <div className="my-1 border-t border-line" />
              <MenuItem href="/profile" onClick={close} icon={<UserIcon className="h-4 w-4" />}>Profile</MenuItem>
              <MenuItem href="/notifications" onClick={close} icon={<Bell className="h-4 w-4" />}>Notifications</MenuItem>
              {can("settings:manage") && <MenuItem href="/settings" onClick={close} icon={<Settings className="h-4 w-4" />}>Settings</MenuItem>}
              <div className="my-1 border-t border-line" />
              <div className="my-1 border-t border-line" />
              <MenuItem danger onClick={async () => { try { await actions.signOut(); close(); router.push("/sign-in"); } catch (error) { toast.error("Could not sign out", error instanceof Error ? error.message : undefined); } }} icon={<LogOut className="h-4 w-4" />}>Sign out</MenuItem>
            </>
          )}
        </Dropdown>
      </div>
    </header>
  );
}

// ---------------- Global search (Ctrl/Cmd + K) ----------------
interface Hit { group: string; label: string; sub?: string; href: string; icon: ReactNode }

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, can, state, org } = useApp();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQ(""); setIdx(0); setTimeout(() => inputRef.current?.focus(), 10); } }, [open]);

  const term = q.trim();
  const [remote, setRemote] = useState<{ term: string; result?: AssetSearchResults; error?: string } | null>(null);
  useEffect(() => {
    if (!open || !state.live || !term) { setRemote(null); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchAssets(org.id, term, controller.signal)
        .then((result) => { if (!controller.signal.aborted) setRemote({ term, result }); })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setRemote({ term, error: error instanceof Error ? error.message : "Search unavailable." });
        });
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, state.live, term, org.id]);
  const remoteResult = open && remote?.term === term ? remote : null;

  const hits = useMemo<Hit[]>(() => {
    const term = q.trim().toLowerCase();
    const pages: NavItem[] = [...NAV.flatMap((g) => g.items), ...EXTRA_PAGES].filter((p) => !p.perm || can(p.perm));
    const match = (...s: (string | undefined)[]) => !term || s.some((x) => x?.toLowerCase().includes(term));
    const out: Hit[] = [];
    pages.filter((p) => match(p.label, p.keywords)).slice(0, term ? 5 : 6).forEach((p) => out.push({ group: "Pages", label: p.label, href: p.href, icon: <p.icon className="h-4 w-4" /> }));
    if (term) {
      const assets = state.live ? remoteResult?.result?.assets ?? [] : data.assets.filter((a) => match(a.name, a.id, a.serialNumber)).slice(0, 6);
      assets.forEach((a) => out.push({ group: "Assets", label: a.name, sub: `${a.id} · ${a.department}`, href: a.category === "Infrastructure" ? `/infrastructure/${a.id}` : `/assets/${a.id}`, icon: <Building2 className="h-4 w-4" /> }));
      const departments = state.live ? remoteResult?.result?.departments ?? [] : data.org.departments
        .filter((name) => match(name)).slice(0, 4).map((name) => ({ name, count: data.assets.filter((a) => a.department === name).length }));
      departments.forEach(({ name, count }) => out.push({ group: "Departments", label: name, sub: count + " assets", href: "/assets?department=" + encodeURIComponent(name), icon: <LayoutGrid className="h-4 w-4" /> }));
      const grants = state.live ? remoteResult?.result?.grants ?? [] : data.grants.filter((g) => match(g.name, g.id, g.funder)).slice(0, 4);
      grants.forEach((g) => out.push({ group: "Grants", label: g.name, sub: `${g.id} · ${g.funder}`, href: `/grants/${g.id}`, icon: <HandCoins className="h-4 w-4" /> }));
      REPORTS.filter((r) => match(r.title, r.group)).slice(0, 4).forEach((r) => out.push({ group: "Financial reports", label: r.title, sub: r.group, href: `/reports?report=${r.key}`, icon: <FileText className="h-4 w-4" /> }));
    }
    return out;
  }, [q, data, can, state.live, remoteResult]);

  useEffect(() => setIdx(0), [q, remoteResult]);
  const go = (h: Hit) => { onClose(); router.push(h.href); };
  let lastGroup = "";

  return (
    <Modal open={open} onClose={onClose} title="Search AssetLink" size="md">
      <div className="-mx-6 -mt-5">
        <div className="flex items-center gap-2 border-b border-line px-5">
          <Search className="h-4 w-4 text-ink-400" aria-hidden />
          <input ref={inputRef} maxLength={120} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search assets, IDs, departments, grants, reports, pages…"
            aria-label="Search query" role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={hits[idx] ? `hit-${idx}` : undefined}
            className="h-12 min-w-0 flex-1 bg-transparent text-[14.5px] caret-brand-600 outline-none placeholder:text-ink-400 focus-visible:ring-0 focus-visible:ring-offset-0"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.max(0, Math.min(hits.length - 1, i + 1))); }
              if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
              if (e.key === "Enter" && hits[idx]) go(hits[idx]);
            }} />
        </div>
        <ul id="search-results" role="listbox" className="max-h-[52vh] relative overflow-y-auto p-2">
          {state.live && term && !remoteResult && <li className="px-3 py-3 text-sm text-ink-500" role="status">Searching workspace…</li>}
          {remoteResult?.error && <li className="px-3 py-3 text-sm text-danger-700" role="status">{remoteResult.error}</li>}
          {hits.length === 0 && (!state.live || remoteResult?.result) && <li className="px-3 py-10 text-center text-sm text-ink-500">No results for “{q}”.</li>}
          {hits.map((h, i) => {
            const header = h.group !== lastGroup ? h.group : null;
            lastGroup = h.group;
            return (
              <li key={`${h.group}-${h.href}-${i}`}>
                {header && <div className="px-3 pt-3 pb-1 text-[12px] font-medium uppercase tracking-wide text-ink-400">{header}</div>}
                <button id={`hit-${i}`} role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={() => go(h)}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left", i === idx ? "bg-brand-50 text-brand-700" : "text-ink-700")}>
                  <span className={cn("grid h-7 w-7 place-items-center rounded-md", i === idx ? "bg-surface text-brand-600" : "bg-canvas text-ink-500")}>{h.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{h.label}</span>
                    {h.sub && <span className="block truncate text-[12px] text-ink-500">{h.sub}</span>}
                  </span>
                  {i === idx && <ArrowRight className="h-4 w-4" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-4 border-t border-line px-5 py-2.5 text-[12px] text-ink-500">
          <span><kbd className="rounded border border-line px-1">↑</kbd> <kbd className="rounded border border-line px-1">↓</kbd> to navigate</span>
          <span><kbd className="rounded border border-line px-1">Enter</kbd> to open</span>
          <span><kbd className="rounded border border-line px-1">Esc</kbd> to close</span>
        </div>
      </div>
    </Modal>
  );
}

function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Help & Support" description="Guides and shortcuts for AssetLink." size="md"
      footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-4 text-[13.5px] text-ink-700">
        {[
          ["Register an asset", "Asset Register → Add Asset. Required fields are validated; the depreciation preview updates as you type.", "/assets/new"],
          ["Run monthly depreciation", "Depreciation → Run Depreciation. The wizard flags missing configuration before posting.", "/depreciation"],
          ["Record an infrastructure condition assessment", "Infrastructure Assets → select an asset → Add Assessment.", "/infrastructure"],
          ["Generate a capital asset disclosure", "Financial Reports → Capital Asset Note Disclosures → Generate → Download PDF.", "/reports?report=capital-note"],
        ].map(([t, b, href]) => (
          <Link key={t} href={href} onClick={onClose} className="flex items-start gap-3 rounded-xl border border-line p-3 hover:border-brand-200 hover:bg-brand-50/40">
            <CircleHelp className="h-4 w-4 mt-0.5 text-brand-500 shrink-0" aria-hidden />
            <span><span className="block font-medium text-ink-900">{t}</span><span className="text-ink-500">{b}</span></span>
          </Link>
        ))}
        <p className="text-[12.5px] text-ink-500">Keyboard: <kbd className="rounded border border-line px-1">⌘/Ctrl</kbd> + <kbd className="rounded border border-line px-1">K</kbd> opens search from anywhere.</p>
        <div className="flex items-center gap-2 text-[12.5px] text-ink-500"><Users className="h-4 w-4" /> Support: support@assetlink.app · Mon–Fri, 8am–6pm ET</div>
      </div>
    </Modal>
  );
}
