"use server";

import { COOKIE, createPersonToken, digest, expires, setSession, token } from "@/lib/auth";
import { db, write } from "@/lib/db";
import { DEMO_ADMIN, DEMO_VOLUNTEER, demoMode, ensureDemoData } from "@/lib/demo";
import { go } from "@/lib/form-result";

export async function enterAsAdmin() {
  await ensureDemoData();
  const admin = demoMode ? await db.admin.findUnique({ where: { email: DEMO_ADMIN.email } }) : null;
  if (!admin) go("/", "error", "Demonstração indisponível no momento.");
  const raw = token(), expiresAt = expires(2 * 60);
  await db.adminSession.create({ data: { hash: digest(raw), expiresAt, adminId: admin!.id } });
  await setSession(COOKIE.admin, raw, expiresAt);
  go("/admin", "message", "Você entrou como administração da demonstração.");
}

export async function enterAsVolunteer() {
  await ensureDemoData();
  const person = demoMode ? await db.person.findUnique({ where: { seedKey: DEMO_VOLUNTEER.seedKey } }) : null;
  if (!person?.active || person.pendingApproval) go("/", "error", "Demonstração indisponível no momento.");
  const session = await write(tx => createPersonToken(tx, person!.id, "SESSION"));
  await setSession(COOKIE.person, session.raw, session.expiresAt);
  go("/minha-escala", "message", "Você entrou como voluntária da demonstração.");
}
