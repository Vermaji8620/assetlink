import {
  Archive, BarChart3, Bell, Building2, Calculator, ClipboardCheck, HandCoins, History, LayoutDashboard, Settings, ShieldCheck, Users, Construction, type LucideIcon,
} from "@/components/icons";
import type { Permission } from "@/lib/permissions";

export interface NavItem { label: string; href: string; icon: LucideIcon; perm?: Permission; keywords?: string }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { label: "Workspace", items: [
    { label: "Overview", href: "/dashboard", icon: LayoutDashboard, keywords: "home dashboard kpi" },
    { label: "Asset Register", href: "/assets", icon: Building2, keywords: "fixed assets list register" },
    { label: "Infrastructure Assets", href: "/infrastructure", icon: Construction, keywords: "roads bridges gasb 34 modified approach condition" },
  ] },
  { label: "Financial Management", items: [
    { label: "Depreciation", href: "/depreciation", icon: Calculator, keywords: "run depreciation calculator schedule" },
    { label: "Grants", href: "/grants", icon: HandCoins, keywords: "grant funding restrictions" },
    { label: "Asset Dispositions", href: "/dispositions", icon: Archive, keywords: "disposal sale retirement" },
  ] },
  { label: "Reporting & Compliance", items: [
    { label: "Financial Reports", href: "/reports", icon: BarChart3, keywords: "reports disclosures rollforward pdf" },
    { label: "Compliance Center", href: "/compliance", icon: ShieldCheck, keywords: "review gasb fasb issues" },
    { label: "Audit Trail", href: "/audit", icon: History, keywords: "activity log changes" },
  ] },
  { label: "Administration", items: [
    { label: "User Management", href: "/users", icon: Users, perm: "users:manage", keywords: "team roles invite" },
    { label: "Settings", href: "/settings", icon: Settings, perm: "settings:manage", keywords: "organization accounting preferences" },
  ] },
];

export const EXTRA_PAGES: NavItem[] = [
  { label: "Add New Asset", href: "/assets/new", icon: Building2, perm: "asset:write", keywords: "register create" },
  { label: "Depreciation Schedules", href: "/depreciation/schedules", icon: Calculator, keywords: "runs history schedule" },
  { label: "Notifications", href: "/notifications", icon: Bell, keywords: "alerts" },
  { label: "User Profile", href: "/profile", icon: ClipboardCheck, keywords: "account password" },
];

const LABELS: Record<string, string> = {
  dashboard: "Overview", assets: "Asset Register", infrastructure: "Infrastructure Assets", depreciation: "Depreciation",
  schedules: "Depreciation Schedules", grants: "Grants", dispositions: "Asset Dispositions", reports: "Financial Reports",
  compliance: "Compliance Center", audit: "Audit Trail", notifications: "Notifications", users: "User Management",
  settings: "Settings", profile: "User Profile", new: "Add New Asset", edit: "Edit Asset",
};

export function breadcrumbs(path: string, resolve: (seg: string) => string | undefined) {
  const segs = path.split("/").filter(Boolean);
  const out: { label: string; href: string }[] = [];
  segs.forEach((s, i) => {
    const href = "/" + segs.slice(0, i + 1).join("/");
    out.push({ label: LABELS[s] ?? resolve(s) ?? s, href });
  });
  return out;
}
