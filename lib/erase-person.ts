import type { Tx } from "./db";
import { erasePersonMail } from "./notifications";
import { DEMO_VOLUNTEER, demoMode } from "./demo";
import { FormError } from "./form-result";

export async function erasePerson(tx: Tx, id: string) {
  if (demoMode && (await tx.person.findUnique({ where: { id } }))?.seedKey === DEMO_VOLUNTEER.seedKey) {
    throw new FormError("Na demonstração, a conta da voluntária de exemplo não pode ser removida.");
  }
  await erasePersonMail(tx, id);
  await tx.person.updateMany({ where: { id }, data: {
    email: null, passwordHash: null, active: false, pendingApproval: false, name: "Voluntário removido", seedKey: null, consentAt: null,
    canEditWorshipNotices: false, canEditWorshipSongs: false,
  } });
  await tx.personSection.deleteMany({ where: { personId: id } });
  await tx.unavailability.deleteMany({ where: { personId: id } });
  await tx.personToken.deleteMany({ where: { personId: id } });
}
