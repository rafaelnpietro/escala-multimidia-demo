import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db, write, type Tx } from "./db";

export const token = () => randomBytes(32).toString("base64url");
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const validToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);
export const expires = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const secure = process.env.NODE_ENV === "production";
export const COOKIE = { admin: "igreja_admin", person: "igreja_voluntario" };
export async function setSession(name: string, raw: string, expiration: Date) {
  (await cookies()).set(name, raw, { httpOnly: true, secure, sameSite: "lax", path: "/", expires: expiration });
}
export async function personSession(requireVerified = false) {
  const raw = (await cookies()).get(COOKIE.person)?.value;
  if (!raw || !validToken(raw)) return null;
  const found = await db.personToken.findUnique({ where: { hash: digest(raw) }, include: { person: true } });
  const allowed = found?.kind === "SESSION" || (!requireVerified && found?.kind === "VIEW");
  return allowed && found.expiresAt > new Date() && found.person.active ? { ...found.person, verified: found.kind === "SESSION" } : null;
}
export async function adminSession() {
  const raw = (await cookies()).get(COOKIE.admin)?.value;
  if (!raw || !validToken(raw)) return null;
  const found = await db.adminSession.findUnique({ where: { hash: digest(raw) }, include: { admin: true } });
  return found && found.expiresAt > new Date() ? found.admin : null;
}
export async function rateLimit(scope: string, limit: number) {
  const request = await headers();
  const ip = request.get("x-vercel-forwarded-for")?.split(",")[0] ??
    (process.env.VERCEL ? "unknown" : request.get("x-forwarded-for")?.split(",")[0] ?? "local");
  return write(async tx => {
    const key = digest(scope + "/" + ip.trim());
    const now = new Date();
    const row = await tx.rateLimit.findUnique({ where: { key } });
    if (!row || row.expiresAt <= now) {
      await tx.rateLimit.upsert({ where: { key }, create: { key, expiresAt: expires(15) },
        update: { count: 1, expiresAt: expires(15) } });
      await tx.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } });
      return true;
    }
    if (row.count >= limit) return false;
    await tx.rateLimit.update({ where: { key }, data: { count: { increment: 1 } } });
    return true;
  });
}
export async function createPersonToken(tx: Tx, personId: string, kind: "EDIT" | "SESSION" | "VIEW") {
  const raw = token();
  const expiresAt = expires(kind === "SESSION" ? 60 * 8 : 30);
  await tx.personToken.create({ data: { personId, kind, hash: digest(raw), expiresAt } });
  return { raw, expiresAt };
}
export function signature(id: string) {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("Configure CRON_SECRET.");
  return createHmac("sha256", secret).update("descadastro/" + id).digest("base64url");
}
export function constantEqual(left: string, right: string) {
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
