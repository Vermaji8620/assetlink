import type { Role } from "@/types";

/** Illustrative, frontend-only permission model. Not a security boundary. */
export type Permission =
  | "asset:write"
  | "depreciation:run"
  | "grant:write"
  | "disposition:request"
  | "disposition:approve"
  | "compliance:review"
  | "infrastructure:assess"
  | "report:generate"
  | "users:manage"
  | "settings:manage";

const ALL: Permission[] = [
  "asset:write", "depreciation:run", "grant:write", "disposition:request", "disposition:approve",
  "compliance:review", "infrastructure:assess", "report:generate", "users:manage", "settings:manage",
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  "Organization Administrator": ALL,
  "Finance Director": ALL.filter(permission => permission !== "settings:manage"),
  "Asset Manager": ["asset:write", "disposition:request", "compliance:review", "infrastructure:assess", "report:generate"],
  Accountant: ["asset:write", "depreciation:run", "grant:write", "disposition:request", "compliance:review", "report:generate"],
  Auditor: ["report:generate"],
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  "Organization Administrator": "Full access, including users, roles and organization settings.",
  "Finance Director": "Oversees financial operations, approves dispositions and manages Asset Managers, Accountants and Auditors.",
  "Asset Manager": "Registers and maintains assets, records condition assessments, requests dispositions.",
  Accountant: "Maintains financial data, runs depreciation and manages grants.",
  Auditor: "Read-only access to financial records, reports and the audit trail.",
};

export const can = (role: Role, p: Permission) => ROLE_PERMISSIONS[role].includes(p);

export function canManageMemberRole(actor: Role, target: Role) {
  return actor === "Organization Administrator" || (actor === "Finance Director"
    && (target === "Asset Manager" || target === "Accountant" || target === "Auditor"));
}
