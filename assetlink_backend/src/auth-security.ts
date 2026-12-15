import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { Db } from "mongodb";

export class AuthError extends Error {
  constructor(publicStatus: number, publicCode: string, message: string) {
    super(message);
    this.status = publicStatus;
    this.code = publicCode;
  }
  readonly status: number;
  readonly code: string;
}

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
const key = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }, (error, result) => error ? reject(error) : resolve(result));
});

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await key(password, salt)).toString("hex");
}

export async function checkPassword(password: string, stored?: string) {
  const [salt, hash] = (stored ?? ("0".repeat(32) + ":" + "0".repeat(128))).split(":");
  const computed = await key(password, salt);
  return timingSafeEqual(computed, Buffer.from(hash, "hex")) && !!stored;
}

export function appOrigin() {
  const configured = process.env.APP_ORIGIN ?? (!process.env.VERCEL ? "http://localhost:3000" : "");
  try {
    const url = new URL(configured);
    if (configured.replace(/\/$/, "") !== url.origin || (process.env.VERCEL && url.protocol !== "https:")) throw new Error();
    return url.origin;
  } catch {
    throw new AuthError(503, "AUTH_CONFIGURATION", "Account services are unavailable.");
  }
}

function cookieName() {
  return appOrigin().startsWith("https:") ? "__Host-assetlink_session" : "assetlink_session";
}

function cookieOptions() {
  return { httpOnly: true, sameSite: "lax" as const, secure: appOrigin().startsWith("https:"), path: "/" };
}

export function readCookie(req: Request) {
  const cookie = req.headers.cookie?.split(";").map(value => value.trim()).find(value => value.startsWith(cookieName() + "="));
  const raw = cookie?.slice(cookieName().length + 1);
  return raw && /^[\w-]{43}$/.test(raw) ? digest(raw) : undefined;
}

export function setCookie(res: Response, token: string, remember: boolean, duration: number) {
  res.cookie(cookieName(), token, { ...cookieOptions(), ...(remember ? { maxAge: duration } : {}) });
}

export function clearCookie(res: Response) {
  res.clearCookie(cookieName(), cookieOptions());
}

export async function limit(db: Db, scope: string, identifier: string, max: number, minutes: number) {
  const interval = minutes * 60_000;
  const bucket = Math.floor(Date.now() / interval);
  const id = digest(scope + ":" + identifier + ":" + bucket);
  const collection = db.collection<{ _id: string; count: number; expiresAt: Date }>("authRateLimits");
  const result = await collection.findOneAndUpdate({ _id: id }, {
    $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 1) * interval) },
  }, { upsert: true, returnDocument: "after" });
  if (!result || result.count > max) throw new AuthError(429, "RATE_LIMIT", "Too many attempts. Please try again later.");
}

export function requireMail() {
  if (!process.env.RESEND_API_KEY || !process.env.AUTH_EMAIL_FROM) {
    throw new AuthError(503, "EMAIL_UNAVAILABLE", "Email delivery is temporarily unavailable.");
  }
}

export async function sendLink(email: string, path: string, token: string, subject: string) {
  requireMail();
  const url = new URL(path, appOrigin());
  url.hash = new URLSearchParams({ token }).toString();
  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(6000),
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.AUTH_EMAIL_FROM, to: [email], subject, text: subject + "\n\n" + url.href + "\n\nIf you did not request this, you can ignore this email." }),
    });
    if (!result.ok) throw new Error();
  } catch {
    throw new AuthError(503, "EMAIL_UNAVAILABLE", "Email delivery is temporarily unavailable.");
  }
}

