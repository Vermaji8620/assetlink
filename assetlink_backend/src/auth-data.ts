import { randomUUID } from "node:crypto";
import type { ClientSession, Db } from "mongodb";
import type { Request, Response } from "express";
import { AuthError, digest, newToken, readCookie, setCookie } from "./auth-security.ts";

export const ROLES = ["Organization Administrator", "Finance Director", "Asset Manager", "Accountant", "Auditor"] as const;
export type Role = typeof ROLES[number];
export function canManageMemberRole(actor: Role, target: Role) {
  return actor === "Organization Administrator" || (actor === "Finance Director"
    && (target === "Asset Manager" || target === "Accountant" || target === "Auditor"));
}
export type Account = {
  _id: string; email: string; firstName: string; lastName: string; passwordHash: string;
  verified: boolean; authVersion: number; pendingOrgName?: string; lastActive: string;
};
export type Member = {
  _id: string; orgId: string; email: string; userId?: string; firstName: string; lastName: string;
  role: Role; status: "Active" | "Invited" | "Deactivated"; department: string; title: string;
};
export type Organization = {
  _id: string; name: string; shortName: string; department: string; type: string; framework: string;
  city: string; state: string; country: string; address: string; phone: string; email: string;
  currency: "USD"; fiscalYearStartMonth: number; capitalizationThreshold: number;
  defaultMethod: string; categories: string[]; departments: string[]; logoInitials: string; membershipRevision: number;
  settingsRevision?: number; logoUrl?: string | null;
  financialSettingsLocked?: boolean; configurationUseRevision?: number; showcaseMarker?: string;
};
export type Session = {
  tokenDigest: string; userId: string; orgId?: string; authVersion: number;
  expiresAt: Date; remember: boolean; signedInAt: string;
};
export type AuthToken = {
  _id: string; tokenDigest: string; kind: "verify" | "reset" | "invite"; subject: string;
  authVersion?: number; expiresAt: Date;
};
export const accounts = (db: Db) => db.collection<Account>("users");
export const members = (db: Db) => db.collection<Member>("memberships");
export const organizations = (db: Db) => db.collection<Organization>("organizations");
export const sessions = (db: Db) => db.collection<Session>("sessions");
export const tokens = (db: Db) => db.collection<AuthToken>("authTokens");
export const uuid = () => randomUUID();
export const duplicate = (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === 11000;

export async function issueLink(db: Db, kind: AuthToken["kind"], subject: string, minutes: number, authVersion?: number) {
  const token = newToken();
  const id = kind + ":" + subject;
  await tokens(db).replaceOne({ _id: id }, {
    kind, subject, tokenDigest: digest(token), expiresAt: new Date(Date.now() + minutes * 60_000), authVersion,
  }, { upsert: true });
  return token;
}

export function tokenQuery(kind: AuthToken["kind"], raw: string) {
  return { kind, tokenDigest: digest(raw), expiresAt: { $gt: new Date() } };
}

export async function consumeLink(db: Db, kind: AuthToken["kind"], raw: string, session: ClientSession) {
  const record = await tokens(db).findOneAndDelete(tokenQuery(kind, raw), { session });
  if (!record) throw new AuthError(400, "INVALID_TOKEN", "This link is invalid or has expired. Request a new link.");
  return record;
}

export async function current(db: Db, req: Request) {
  const tokenDigest = readCookie(req);
  const session = tokenDigest ? await sessions(db).findOne({ tokenDigest, expiresAt: { $gt: new Date() } }) : null;
  const account = session && await accounts(db).findOne({ _id: session.userId, verified: true, authVersion: session.authVersion });
  if (!session || !account) throw new AuthError(401, "SESSION_REQUIRED", "Sign in to continue.");
  return { session, account };
}

export async function startSession(db: Db, req: Request, res: Response, account: Account, remember: boolean, orgId?: string) {
  const duration = (remember ? 30 * 24 : 12) * 60 * 60 * 1000;
  const token = newToken();
  const previous = readCookie(req);
  const signedInAt = new Date().toISOString();
  const session: Session = {
    tokenDigest: digest(token), userId: account._id, orgId, authVersion: account.authVersion,
    expiresAt: new Date(Date.now() + duration), remember, signedInAt,
  };
  await sessions(db).insertOne(session);
  if (previous) await sessions(db).deleteOne({ tokenDigest: previous });
  setCookie(res, token, remember, duration);
  return session;
}

export function publicOrg({ _id, membershipRevision: _revision, configurationUseRevision: _usage, showcaseMarker: _marker, ...org }: Organization) {
  return { id: _id, ...org };
}

export async function lockFinancialSettings(db: Db, expected: Organization, session: ClientSession) {
  const org = await organizations(db).findOne({ _id: expected._id }, { session });
  if (!org || org.framework !== expected.framework || org.fiscalYearStartMonth !== expected.fiscalYearStartMonth) {
    throw new AuthError(409, "SETTINGS_CHANGED", "Accounting settings changed. Refresh and try again.");
  }
  if (!org.financialSettingsLocked) {
    await organizations(db).updateOne({ _id: org._id }, { $set: { financialSettingsLocked: true } }, { session });
  }
}

export function publicUser(account: Pick<Account, "_id" | "firstName" | "lastName" | "email" | "lastActive">, member?: Member, orgIds: string[] = []) {
  return {
    id: account._id, firstName: account.firstName, lastName: account.lastName, email: account.email,
    lastActive: account.lastActive, role: member?.role ?? "Organization Administrator", orgIds,
    department: member?.department ?? "Finance", title: member?.title ?? "", status: member?.status ?? "Active",
  };
}

export async function workspace(db: Db, account: Account, session: Session) {
  const allowed = await members(db).find({ userId: account._id, status: "Active" }).sort({ _id: 1 }).toArray();
  const orgIds = allowed.map(member => member.orgId);
  const orgs = await organizations(db).find({ _id: { $in: orgIds } }).toArray();
  const member = allowed.find(item => item.orgId === session.orgId);
  const activeOrg = member && orgs.find(org => org._id === member.orgId);
  let team: ReturnType<typeof publicUser>[] = [];
  if (activeOrg && member && (member.role === ROLES[0] || member.role === ROLES[1])) {
    const entries = await members(db).find({ orgId: activeOrg._id }).toArray();
    const userIds = entries.flatMap(item => item.userId ? [item.userId] : []);
    const users = await accounts(db).find({ _id: { $in: userIds } }, { projection: { passwordHash: 0 } }).toArray();
    const byId = new Map(users.map(user => [user._id, user]));
    team = entries.map(item => publicUser(byId.get(item.userId ?? "") ?? {
      _id: item.userId ?? item._id, email: item.email, firstName: item.firstName, lastName: item.lastName, lastActive: "",
    }, item, [item.orgId]));
  }
  return {
    user: publicUser(account, member, orgIds), organizations: orgs.map(publicOrg), members: team,
    session: { userId: account._id, orgId: activeOrg?._id ?? "", role: member?.role ?? ROLES[0], remember: session.remember, signedInAt: session.signedInAt },
    pendingOrgName: account.pendingOrgName,
  };
}

export async function manager(db: Db, req: Request) {
  const { session, account } = await current(db, req);
  if (req.method !== "GET" && req.get("x-assetlink-workspace") !== session.orgId) {
    throw new AuthError(409, "WORKSPACE_CHANGED", "The active workspace changed. Refresh and try again.");
  }
  const member = await members(db).findOne({ orgId: session.orgId ?? "", userId: account._id, status: "Active" });
  if (!member || !([ROLES[0], ROLES[1]] as Role[]).includes(member.role)) {
    throw new AuthError(403, "FORBIDDEN", "You cannot manage this workspace’s team.");
  }
  return { session, account, member };
}

