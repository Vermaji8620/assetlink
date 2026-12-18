import { Router } from "express";
import type { Request, Response, RequestHandler } from "express";
import { getDatabase } from "./database.ts";
import { appOrigin, AuthError, checkPassword, digest, clearCookie, hashPassword, limit, readCookie, requireMail, sendLink } from "./auth-security.ts";
import { accounts, consumeLink, current, duplicate, issueLink, manager, members, organizations, ROLES, sessions, startSession, tokenQuery, tokens, uuid, workspace } from "./auth-data.ts";
import type { Account, Member, Organization, Role } from "./auth-data.ts";
import type { Db } from "mongodb";
import { canManageMemberRole } from "./auth-data.ts";

export const authRouter = Router();
const invalid = (message = "Check the submitted fields.") => new AuthError(422, "INVALID_INPUT", message);
const conflict = (message: string) => new AuthError(409, "CONFLICT", message);
const invalidLink = () => new AuthError(400, "INVALID_TOKEN", "This link is invalid or has expired. Request a new link.");

function body(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}

function field(input: Record<string, unknown>, name: string, min = 1, max = 120) {
  const value = typeof input[name] === "string" ? input[name].trim() : "";
  if (value.length < min || value.length > max) throw invalid("Check the " + name + " field.");
  return value;
}

function emailField(input: Record<string, unknown>) {
  const email = field(input, "email", 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid("Enter a valid email address.");
  return email;
}

function passwordField(input: Record<string, unknown>, name = "password", strong = true) {
  const value = input[name];
  if (typeof value !== "string" || value.length > 128 || !value.length) throw invalid("Enter a password of up to 128 characters.");
  if (strong && (value.length < 8 || !/[A-Z]/.test(value) || !/[0-9]/.test(value) || !/[^A-Za-z0-9]/.test(value))) {
    throw invalid("Use at least 8 characters, including an uppercase letter, number, and symbol.");
  }
  return value;
}

function tokenField(input: Record<string, unknown>) {
  const token = field(input, "token", 43, 43);
  if (!/^[\w-]{43}$/.test(token)) throw invalidLink();
  return token;
}

function choice<T extends string>(input: Record<string, unknown>, name: string, allowed: readonly T[]): T {
  const value = input[name];
  const match = allowed.find(item => item === value);
  if (!match) throw invalid("Check the " + name + " field.");
  return match;
}

type Action = (db: Db, req: Request, res: Response) => Promise<unknown>;
const action = (fn: Action, publicLimit?: number): RequestHandler => async (req, res) => {
  if (req.method !== "GET" && req.get("origin") !== appOrigin()) {
    throw new AuthError(403, "INVALID_ORIGIN", "Request origin is not allowed.");
  }
  const db = await getDatabase();
  if (publicLimit) {
    const ip = process.env.VERCEL ? req.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : req.ip;
    await limit(db, req.path, ip || "unknown", publicLimit, 15);
  }
  await fn(db, req, res);
};

function accepted(res: Response) {
  res.status(202).json({ ok: true });
}

async function emailToken(db: Db, account: Account, kind: "verify" | "reset") {
  const raw = await issueLink(db, kind, account._id, kind === "verify" ? 1440 : 30, account.authVersion);
  await sendLink(account.email, kind === "verify" ? "/verify-email" : "/reset-password", raw,
    kind === "verify" ? "Verify your AssetLink email address" : "Reset your AssetLink password");
}

authRouter.post("/auth/register", action(async (db, req, res) => {
  requireMail();
  const input = body(req.body);
  const email = emailField(input);
  const firstName = field(input, "firstName");
  const lastName = field(input, "lastName");
  const pendingOrgName = field(input, "orgName", 2);
  const password = passwordField(input);
  if (input.terms !== true) throw invalid("Accept the terms to continue.");
  await limit(db, "register-email", email, 4, 60);
  try {
    const account: Account = {
      _id: uuid(), email, firstName, lastName, pendingOrgName, verified: false, authVersion: 0,
      passwordHash: await hashPassword(password), lastActive: "",
    };
    await accounts(db).insertOne(account);
    await emailToken(db, account, "verify");
  } catch (error) {
    if (!duplicate(error)) throw error;
  }
  accepted(res);
}, 12));

authRouter.post("/auth/verification/resend", action(async (db, req, res) => {
  requireMail();
  const email = emailField(body(req.body));
  await limit(db, "resend-email", email, 3, 15);
  const account = await accounts(db).findOne({ email, verified: false });
  if (account) await emailToken(db, account, "verify");
  accepted(res);
}, 15));

authRouter.post("/auth/verify-email", action(async (db, req, res) => {
  const input = body(req.body);
  const raw = tokenField(input);
  const password = passwordField(input, "password", false);
  const link = await tokens(db).findOne(tokenQuery("verify", raw));
  await limit(db, "verification-token", digest(raw), 8, 15);
  const candidate = link && await accounts(db).findOne({ _id: link.subject, verified: false });
  if (!candidate || !await checkPassword(password, candidate.passwordHash)) throw invalidLink();
  const account = await db.client.withSession(tx => tx.withTransaction(async () => {
    await consumeLink(db, "verify", raw, tx);
    const verified = await accounts(db).findOneAndUpdate({
      _id: candidate._id, passwordHash: candidate.passwordHash, verified: false,
    }, { $set: { verified: true, lastActive: new Date().toISOString() } }, { session: tx, returnDocument: "after" });
    if (!verified) throw invalidLink();
    return verified;
  }));
  const session = await startSession(db, req, res, account, false);
  res.json(await workspace(db, account, session));
}, 15));

authRouter.post("/auth/sign-in", action(async (db, req, res) => {
  const input = body(req.body);
  const email = emailField(input);
  const password = passwordField(input, "password", false);
  await limit(db, "signin-email", email, 10, 15);
  const account = await accounts(db).findOne({ email });
  if (!await checkPassword(password, account?.passwordHash) || !account) {
    throw new AuthError(401, "INVALID_CREDENTIALS", "The email or password is incorrect.");
  }
  if (!account.verified) throw new AuthError(403, "EMAIL_UNVERIFIED", "Verify your email to continue.");
  const membership = await members(db).findOne({ userId: account._id, status: "Active" }, { sort: { _id: 1 } });
  account.lastActive = new Date().toISOString();
  await accounts(db).updateOne({ _id: account._id }, { $set: { lastActive: account.lastActive } });
  const session = await startSession(db, req, res, account, input.remember === true, membership?.orgId);
  res.json(await workspace(db, account, session));
}, 35));

authRouter.get("/auth/session", action(async (db, req, res) => {
  if (!readCookie(req)) {
    res.json(null);
    return;
  }
  try {
    const { account, session } = await current(db, req);
    res.json(await workspace(db, account, session));
  } catch (error) {
    if (!(error instanceof AuthError) || error.status !== 401) throw error;
    clearCookie(res);
    res.json(null);
  }
}));

authRouter.post("/auth/sign-out", action(async (db, req, res) => {
  const tokenDigest = readCookie(req);
  if (tokenDigest) await sessions(db).deleteOne({ tokenDigest });
  clearCookie(res);
  res.json({ ok: true });
}));

authRouter.post("/auth/forgot-password", action(async (db, req, res) => {
  requireMail();
  const email = emailField(body(req.body));
  await limit(db, "reset-email", email, 3, 15);
  const account = await accounts(db).findOne({ email });
  if (account) {
    try { await emailToken(db, account, "reset"); }
    catch (error) {
      if (!(error instanceof AuthError) || error.code !== "EMAIL_UNAVAILABLE") throw error;
      console.error("auth.reset_email_delivery_failed", { requestId: res.locals.requestId });
    }
  }
  accepted(res);
}, 15));

authRouter.post("/auth/reset-password", action(async (db, req, res) => {
  const input = body(req.body);
  const raw = tokenField(input);
  const password = passwordField(input);
  if (!await tokens(db).findOne(tokenQuery("reset", raw))) throw invalidLink();
  const passwordHash = await hashPassword(password);
  await db.client.withSession(tx => tx.withTransaction(async () => {
    const link = await consumeLink(db, "reset", raw, tx);
    const result = await accounts(db).updateOne({ _id: link.subject, authVersion: link.authVersion }, {
      $set: { passwordHash, verified: true }, $inc: { authVersion: 1 },
    }, { session: tx });
    if (!result.modifiedCount) throw invalidLink();
    await sessions(db).deleteMany({ userId: link.subject }, { session: tx });
  }));
  const currentDigest = readCookie(req);
  if (currentDigest) await sessions(db).deleteOne({ tokenDigest: currentDigest });
  clearCookie(res);
  res.json({ ok: true });
}, 15));

authRouter.post("/onboarding/complete", action(async (db, req, res) => {
  const { account, session } = await current(db, req);
  if (!account.pendingOrgName) {
    if (session.orgId) { res.json(await workspace(db, account, session)); return; }
    throw new AuthError(403, "ONBOARDING_UNAVAILABLE", "You need an invitation to join a workspace.");
  }
  const input = body(req.body);
  const name = field(input, "name", 2);
  const city = field(input, "city");
  const state = field(input, "state");
  const country = field(input, "country");
  const type = choice(input, "type", ["government", "nonprofit"]);
  const framework = choice(input, "framework", ["GASB 34", "FASB ASC 360"]);
  const defaultMethod = choice(input, "defaultMethod", ["Straight-Line", "Declining Balance", "Units of Production", "Modified Approach", "Non-Depreciable"]);
  const fiscalYearStartMonth = input.fiscalYearStartMonth;
  const capitalizationThreshold = input.capitalizationThreshold;
  if (typeof fiscalYearStartMonth !== "number" || !Number.isInteger(fiscalYearStartMonth) || fiscalYearStartMonth < 1 || fiscalYearStartMonth > 12 ||
      typeof capitalizationThreshold !== "number" || !Number.isFinite(capitalizationThreshold) || capitalizationThreshold < 0 || capitalizationThreshold > 1_000_000) throw invalid();
  const list = (name: string) => {
    const values = input[name];
    if (!Array.isArray(values) || !values.length || values.length > 50) throw invalid("Check the " + name + " list.");
    return [...new Set(values.map(value => field({ value }, "value", 1, 80)))];
  };
  const categories = list("categories");
  const departments = list("departments");
  const supported = ["Infrastructure", "Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"];
  if (categories.some(category => !supported.includes(category))) throw invalid("Choose supported asset categories.");
  const id = uuid();
  const org: Organization = {
    _id: id, name, shortName: name.split(/\s+/).slice(-1)[0], department: "Finance Department", type, framework, city, state, country,
    address: city + ", " + state, phone: "", email: "", currency: "USD", fiscalYearStartMonth, capitalizationThreshold,
    defaultMethod, categories, departments, logoInitials: name.split(/\s+/).slice(0, 2).map(value => value[0]).join("").toUpperCase(),
    membershipRevision: 0,
  };
  await db.client.withSession(tx => tx.withTransaction(async () => {
    const result = await accounts(db).updateOne({ _id: account._id, pendingOrgName: { $exists: true } }, { $unset: { pendingOrgName: "" } }, { session: tx });
    if (!result.modifiedCount) throw conflict("This account already completed onboarding. Refresh to open your workspace.");
    await organizations(db).insertOne(org, { session: tx });
    await members(db).insertOne({
      _id: uuid(), orgId: id, email: account.email, userId: account._id, firstName: account.firstName, lastName: account.lastName,
      role: ROLES[0], status: "Active", department: departments.find(name => name.toLowerCase() === "finance") ?? departments[0], title: ROLES[0],
    }, { session: tx });
    const updated = await sessions(db).updateOne({ tokenDigest: session.tokenDigest }, { $set: { orgId: id } }, { session: tx });
    if (!updated.matchedCount) throw new AuthError(401, "SESSION_REQUIRED", "Sign in to continue.");
  }));
  delete account.pendingOrgName;
  res.json(await workspace(db, account, { ...session, orgId: id }));
}));

authRouter.get("/organizations", action(async (db, req, res) => {
  const { account, session } = await current(db, req);
  res.json((await workspace(db, account, session)).organizations);
}));

authRouter.post("/auth/switch-organization", action(async (db, req, res) => {
  const { account, session } = await current(db, req);
  const orgId = field(body(req.body), "orgId");
  const membership = await members(db).findOne({ orgId, userId: account._id, status: "Active" });
  if (!membership) throw new AuthError(403, "FORBIDDEN", "You do not have access to that workspace.");
  const updated = await sessions(db).updateOne({ tokenDigest: session.tokenDigest }, { $set: { orgId } });
  if (!updated.matchedCount) throw new AuthError(401, "SESSION_REQUIRED", "Sign in to continue.");
  res.json(await workspace(db, account, { ...session, orgId }));
}));

authRouter.get("/me", action(async (db, req, res) => {
  const { account, session } = await current(db, req);
  res.json((await workspace(db, account, session)).user);
}));

authRouter.patch("/me", action(async (db, req, res) => {
  const { account, session } = await current(db, req);
  if (req.get("x-assetlink-workspace") !== session.orgId) throw conflict("The active workspace changed. Refresh and try again.");
  const input = body(req.body);
  const firstName = field(input, "firstName");
  const lastName = field(input, "lastName");
  const department = field(input, "department");
  const title = field(input, "title", 2);
  await db.client.withSession(tx => tx.withTransaction(async () => {
    await accounts(db).updateOne({ _id: account._id }, { $set: { firstName, lastName } }, { session: tx });
    if (session.orgId) {
      const filter = { orgId: session.orgId, userId: account._id, status: "Active" as const };
      const member = await members(db).findOne(filter, { session: tx });
      if (!member) throw new AuthError(403, "FORBIDDEN", "You do not have access to that workspace.");
      if (department !== member.department) {
        const org = await organizations(db).findOneAndUpdate({ _id: session.orgId }, { $inc: { membershipRevision: 1 } }, { session: tx, returnDocument: "after" });
        if (!org?.departments.includes(department)) throw invalid("Choose a department configured in this workspace.");
      }
      await members(db).updateOne(filter, { $set: { department, title } }, { session: tx });
    }
  }));
  res.json(await workspace(db, { ...account, firstName, lastName }, session));
}));

authRouter.post("/me/change-password", action(async (db, req, res) => {
  const { account, session } = await current(db, req);
  const input = body(req.body);
  await limit(db, "change-password", account._id, 8, 15);
  const old = passwordField(input, "current", false);
  const next = passwordField(input, "next");
  if (!await checkPassword(old, account.passwordHash)) throw invalid("Current password is incorrect.");
  const passwordHash = await hashPassword(next);
  await db.client.withSession(tx => tx.withTransaction(async () => {
    const result = await accounts(db).updateOne({ _id: account._id, authVersion: account.authVersion }, {
      $set: { passwordHash }, $inc: { authVersion: 1 },
    }, { session: tx });
    if (!result.modifiedCount) throw conflict("The password changed. Sign in again.");
    await sessions(db).deleteMany({ userId: account._id }, { session: tx });
  }));
  const updated = { ...account, authVersion: account.authVersion + 1 };
  const renewed = await startSession(db, req, res, updated, session.remember, session.orgId);
  res.json(await workspace(db, updated, renewed));
}, 20));

function canCopyPreviewInvitation(actor: Member, email: string) {
  if (actor.role !== ROLES[0] || email !== process.env.PREVIEW_INVITE_EMAIL?.trim().toLowerCase()) return false;
  if (process.env.VERCEL || process.env.VERCEL_ENV) {
    return process.env.VERCEL === "1" && process.env.VERCEL_ENV === "preview"
      && process.env.PREVIEW_INVITE_LINKS === "1";
  }
  if (process.env.NODE_ENV === "production" || process.env.LOCAL_INVITE_LINKS !== "1") return false;
  const origin = new URL(appOrigin());
  return origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
}

async function inviteLink(db: Db, member: Member, copyInPreview: boolean) {
  const raw = await issueLink(db, "invite", member._id, 7 * 24 * 60);
  if (copyInPreview) {
    const url = new URL("/accept-invitation", appOrigin());
    url.hash = new URLSearchParams({ token: raw }).toString();
    return url.href;
  }
  await sendLink(member.email, "/accept-invitation", raw, "Join your team on AssetLink");
}

authRouter.get("/members", action(async (db, req, res) => {
  const { account, session } = await manager(db, req);
  res.json((await workspace(db, account, session)).members);
}));

authRouter.post("/invitations", action(async (db, req, res) => {
  const { account, session, member: actor } = await manager(db, req);
  const input = body(req.body);
  const membership: Member = {
    _id: uuid(), orgId: actor.orgId, email: emailField(input), firstName: field(input, "firstName"), lastName: field(input, "lastName"),
    department: field(input, "department"), title: field(input, "title", 2), role: choice(input, "role", ROLES), status: "Invited",
  };
  if (!canManageMemberRole(actor.role, membership.role)) throw new AuthError(403, "FORBIDDEN", "You cannot invite a user to this role.");
  const copyInPreview = canCopyPreviewInvitation(actor, membership.email);
  if (!copyInPreview) requireMail();
  try {
    await db.client.withSession(tx => tx.withTransaction(async () => {
      const org = await organizations(db).findOneAndUpdate({ _id: actor.orgId }, { $inc: { membershipRevision: 1 } }, { session: tx, returnDocument: "after" });
      const editor = await members(db).findOne({ _id: actor._id, status: "Active", role: { $in: [ROLES[0], ROLES[1]] } }, { session: tx });
      if (!editor || !canManageMemberRole(editor.role, membership.role)) throw new AuthError(403, "FORBIDDEN", "You cannot invite a user to this role.");
      if (!org?.departments.includes(membership.department)) throw invalid("Choose a department configured in this workspace.");
      await members(db).insertOne(membership, { session: tx });
    }));
  }
  catch (error) { if (duplicate(error)) throw conflict("This email already has a membership or invitation in this workspace."); throw error; }
  let emailDelivered = true;
  let previewInviteUrl: string | undefined;
  try {
    previewInviteUrl = await inviteLink(db, membership, copyInPreview);
    if (previewInviteUrl) emailDelivered = false;
  }
  catch (error) {
    if (!(error instanceof AuthError) || error.code !== "EMAIL_UNAVAILABLE") throw error;
    emailDelivered = false;
  }
  res.status(201).json({ ...(await workspace(db, account, session)), emailDelivered, previewInviteUrl });
}, 30));

authRouter.post("/invitations/:id/resend", action(async (db, req, res) => {
  const { member: actor } = await manager(db, req);
  const invite = await members(db).findOne({ _id: req.params.id as string, orgId: actor.orgId, status: "Invited" });
  if (!invite) throw new AuthError(404, "NOT_FOUND", "Invitation not found.");
  if (!canManageMemberRole(actor.role, invite.role)) throw new AuthError(403, "FORBIDDEN", "You cannot resend an invitation for this role.");
  await limit(db, "invitation-resend", invite._id, 3, 15);
  const copyInPreview = canCopyPreviewInvitation(actor, invite.email);
  const previewInviteUrl = await inviteLink(db, invite, copyInPreview);
  if (previewInviteUrl) return res.json({ previewInviteUrl });
  accepted(res);
}));

authRouter.post("/auth/accept-invitation", action(async (db, req, res) => {
  const input = body(req.body);
  const raw = tokenField(input);
  const link = await tokens(db).findOne(tokenQuery("invite", raw));
  const invite = link && await members(db).findOne({ _id: link.subject, status: "Invited" });
  if (!invite) throw invalidLink();
  const existing = await accounts(db).findOne({ email: invite.email });
  if (existing) {
    const { account } = await current(db, req);
    if (account._id !== existing._id) throw new AuthError(403, "WRONG_ACCOUNT", "Sign in with the email address that received the invitation.");
  }
  const account: Account = existing ?? {
    _id: uuid(), email: invite.email, firstName: invite.firstName, lastName: invite.lastName,
    passwordHash: await hashPassword(passwordField(input)), verified: true, authVersion: 0, lastActive: new Date().toISOString(),
  };
  try {
    await db.client.withSession(tx => tx.withTransaction(async () => {
      await consumeLink(db, "invite", raw, tx);
      if (!existing) await accounts(db).insertOne(account, { session: tx });
      const result = await members(db).updateOne({ _id: invite._id, status: "Invited" }, {
        $set: { status: "Active", userId: account._id },
      }, { session: tx });
      if (!result.modifiedCount) throw invalidLink();
    }));
  } catch (error) {
    if (duplicate(error)) throw conflict("Sign in with the invited account and open the invitation again.");
    throw error;
  }
  const session = await startSession(db, req, res, account, false, invite.orgId);
  res.json(await workspace(db, account, session));
}, 15));

authRouter.patch("/members/:id", action(async (db, req, res) => {
  const { account, session, member: actor } = await manager(db, req);
  const id = req.params.id as string;
  const input = body(req.body);
  const patch: Partial<Member> = {};
  if ("role" in input) patch.role = choice(input, "role", ROLES);
  if ("department" in input) patch.department = field(input, "department");
  if ("title" in input) patch.title = field(input, "title", 2);
  if ("status" in input) patch.status = choice(input, "status", ["Active", "Deactivated"] as const);
  if (!Object.keys(patch).length) throw invalid();
  await db.client.withSession(tx => tx.withTransaction(async () => {
    // Serialize membership edits in a workspace so two administrators cannot remove the last administrator.
    await organizations(db).updateOne({ _id: actor.orgId }, { $inc: { membershipRevision: 1 } }, { session: tx });
    const editor = await members(db).findOne({ _id: actor._id, status: "Active", role: { $in: [ROLES[0], ROLES[1]] } }, { session: tx });
    if (!editor) throw new AuthError(403, "FORBIDDEN", "Your access changed. Refresh and try again.");
    const target = await members(db).findOne({ orgId: actor.orgId, $or: [{ userId: id }, { _id: id }] }, { session: tx });
    if (!target) throw new AuthError(404, "NOT_FOUND", "Member not found.");
    if (!canManageMemberRole(editor.role, target.role) || (patch.role && !canManageMemberRole(editor.role, patch.role))) {
      throw new AuthError(403, "FORBIDDEN", "You cannot manage this member or assign that role.");
    }
    // A legacy department should not block unrelated updates such as reactivation.
    // Validate only when the request changes the member's department.
    if (patch.department && patch.department !== target.department) {
      const org = await organizations(db).findOne({ _id: actor.orgId }, { session: tx });
      if (!org?.departments.includes(patch.department)) throw invalid("Choose a department configured in this workspace.");
    }
    if (target.status === "Invited" && patch.status) throw conflict("The invited person must accept through their email link.");
    const removesAdministrator = target.role === ROLES[0] && target.status === "Active"
      && ((patch.role !== undefined && patch.role !== ROLES[0]) || patch.status === "Deactivated");
    if (removesAdministrator) {
      const other = await members(db).findOne({ orgId: actor.orgId, role: ROLES[0], status: "Active", _id: { $ne: target._id } }, { session: tx });
      if (!other) throw conflict("Keep at least one active organization administrator.");
    }
    await members(db).updateOne({ _id: target._id }, { $set: patch }, { session: tx });
  }));
  res.json(await workspace(db, account, session));
}));

