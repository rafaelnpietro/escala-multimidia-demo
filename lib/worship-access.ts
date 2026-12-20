import { adminSession, personSession } from "./auth";
import type { Tx } from "./db";
import { FormError } from "./form-result";

export async function worshipAccess() {
  const admin = await adminSession();
  if (admin) return { admin: true, personId: null, notices: true, songs: true } as const;
  const person = await personSession(true);
  if (!person || person.pendingApproval || !person.email || !person.consentAt) return null;
  return {
    admin: false, personId: person.id, notices: person.canEditWorshipNotices, songs: person.canEditWorshipSongs,
  } as const;
}

export async function verifyWorshipEdit(tx: Tx, access: Awaited<ReturnType<typeof worshipAccess>>, area: "notices" | "songs") {
  if (access?.admin) return;
  if (access?.[area]) {
    const person = await tx.person.findUnique({ where: { id: access.personId } });
    const permitted = area === "notices" ? person?.canEditWorshipNotices : person?.canEditWorshipSongs;
    if (permitted && person?.active && !person.pendingApproval && person.email && person.consentAt) return;
  }
  throw new FormError("Sua conta não tem permissão para editar esta parte do culto.");
}
