import { randomUUID } from "node:crypto";
import { createPersonToken, signature } from "./auth";
import { db, write } from "./db";
import { appUrl, sendMail } from "./mail-transport";

export async function sendMagic(personId: string, email: string) {
  const link = await write(async tx => {
    const person = await tx.person.findUnique({ where: { id: personId } });
    if (!person?.active || person.pendingApproval || !person.consentAt || person.email !== email) return null;
    return createPersonToken(tx, personId, "EDIT");
  });
  if (!link) return;
  const key = randomUUID();
  const mail = {
    subject: "Crie ou redefina sua senha da escala",
    text: "Use o link abaixo para criar ou redefinir sua senha da escala. Ele expira em 30 minutos e pode ser usado uma vez.\n\n"
      + appUrl() + "/acesso/" + link.raw + "\n\nDescadastro e exclusão dos dados: "
      + appUrl() + "/descadastro/" + personId + "?s=" + signature(personId),
  };
  const log = await db.notificationLog.create({
    data: { key, type: "MAGIC_LINK", personId, recipient: email, payload: {}, dueAt: new Date(), status: "SENDING" },
  });
  try {
    const status = await sendMail(email, mail, key);
    await db.notificationLog.updateMany({ where: { id: log.id }, data: {
      status, sentAt: new Date(), payload: status === "PREVIEW" && process.env.NODE_ENV !== "production" ? mail : {},
    } });
  } catch {
    await db.notificationLog.updateMany({ where: { id: log.id }, data: { status: "FAILED", error: "Falha no envio." } });
    throw new Error("O e-mail de acesso não saiu. Solicite outro link em alguns minutos.");
  }
}
