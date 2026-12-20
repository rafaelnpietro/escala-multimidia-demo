import { randomUUID } from "node:crypto";
import { availabilityConflicts } from "./availability-conflicts";
import { dateKey } from "./calendar";
import { signature } from "./auth";
import { db, write, type Tx } from "./db";
import { appUrl, sendMail } from "./mail-transport";
import { decodeNotice, encodeNotice, referencedPeople, renderNotice, type Notice } from "./notification-content";

type Recipient = { email: string; id: string };
const BATCH_MS = 5 * 60_000;
const LEASE_MS = 2 * 60_000;
// O Resend retém chaves de idempotência por 24 h. Encerre tentativas automáticas antes desse limite.
const RETRY_WINDOW = 23 * 60 * 60_000;
export const URGENT_TYPES = ["URGENT_CHANGE", "URGENT_ADMIN", "AVAILABILITY_CONFLICT", "SCHEDULE_APPROVAL", "WEEKLY_REMINDER", "WEEKLY_RESEND"];
export function unsubscribeUrl(id: string, admin = false) {
  const scope = admin ? "admin/" + id : id;
  return appUrl() + (admin ? "/avisos-admin/" : "/descadastro/") + id + "?s=" + signature(scope);
}

export async function enqueueChange(tx: Tx, recipient: Recipient, notice: Extract<Notice, { kind: "person" | "admin" }>, immediate: boolean, now: Date) {
  const admin = notice.kind === "admin";
  const type = admin ? immediate ? "URGENT_ADMIN" : "ADMIN_SUMMARY" : immediate ? "URGENT_CHANGE" : "SCHEDULE_CHANGE";
  const personId = admin ? null : recipient.id;
  const pending = immediate ? null : await tx.notificationLog.findFirst({
    where: { recipient: recipient.email, personId, type, status: "PENDING", attempts: 0, dueAt: { gt: now } },
    orderBy: { dueAt: "asc" },
  });
  const previous = pending && decodeNotice(pending.payload);
  let combined = notice;
  if (notice.kind === "admin" && previous?.kind === "admin") combined = { ...notice, events: [...previous.events, ...notice.events] };
  if (notice.kind === "person" && previous?.kind === "person") combined = { ...notice, events: [...previous.events, ...notice.events] };
  if (pending) {
    await tx.notificationLog.update({ where: { id: pending.id }, data: { payload: encodeNotice(combined) } });
    return;
  }
  await tx.notificationLog.create({ data: {
    key: type + "/" + randomUUID(), type, personId, recipient: recipient.email,
    payload: encodeNotice(combined), dueAt: new Date(+now + (immediate ? 0 : BATCH_MS)),
  } });
}

export async function erasePersonMail(tx: Tx, id: string) {
  await tx.notificationLog.deleteMany({ where: { OR: [
    { personId: id },
    { payload: { path: ["people"], array_contains: [id] } },
    { type: "AVAILABILITY_CONFLICT", payload: { path: ["conflicts"], array_contains: [{ personId: id }] } },
  ] } });
}

export async function flushNotifications({ urgent = false, now = new Date() } = {}) {
  const types = urgent ? URGENT_TYPES : [...URGENT_TYPES, "SCHEDULE_CHANGE", "ADMIN_SUMMARY"];
  const lease = new Date(+now + LEASE_MS);
  const cutoff = new Date(+now - RETRY_WINDOW);
  const rows = await write(async tx => {
    await tx.notificationLog.updateMany({ where: { type: { in: types }, createdAt: { lt: cutoff },
      OR: [{ status: "PENDING" }, { status: "SENDING", leaseUntil: { lte: now } }] },
      data: { status: "FAILED", leaseUntil: null, error: "Prazo de envio automático encerrado." } });
    const due = await tx.notificationLog.findMany({
      where: { type: { in: types }, dueAt: { lte: now }, OR: [
        { status: "PENDING" }, { status: "SENDING", leaseUntil: { lte: now } },
      ] },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: 25,
    });
    if (due.length) await tx.notificationLog.updateMany({ where: { id: { in: due.map(row => row.id) } },
      data: { status: "SENDING", leaseUntil: lease, attempts: { increment: 1 } } });
    return due;
  });
  let sent = 0;
  // A taxa padrão do provedor é baixa. Processar em sequência facilita os retries.
  for (const row of rows) {
    const where = { id: row.id, leaseUntil: lease, status: "SENDING" as const };
    try {
      const claim = await write(async tx => {
        const current = await tx.notificationLog.findFirst({ where });
        if (!current) return null;
        const person = row.personId ? await tx.person.findUnique({ where: { id: row.personId }, include: { _count: { select: { sections: true } } } }) : null;
        const admin = row.personId ? null : await tx.admin.findUnique({ where: { email: row.recipient } });
        const weekly = row.type === "WEEKLY_REMINDER" || row.type === "WEEKLY_RESEND";
        if (row.personId ? (!person?.consentAt || person.email !== row.recipient || (weekly && (!person.active || person.pendingApproval || !person._count.sections))) : !admin?.alerts) {
          await tx.notificationLog.updateMany({ where, data: { status: "FAILED", error: "Destinatário sem autorização atual.", leaseUntil: null } });
          return null;
        }
        const frozen = current.payload as { subject?: string; text?: string; people?: string[] };
        const service = weekly && row.serviceDate ? await tx.service.findUnique({
          where: { date: row.serviceDate },
          select: { cancelled: true, assignments: {
            orderBy: [{ section: "asc" }, { slot: "asc" }], select: { personId: true, section: true },
          } },
        }) : null;
        if (weekly && (!service || service.cancelled)) {
          await tx.notificationLog.updateMany({ where, data: { status: "FAILED", leaseUntil: null, error: "Culto cancelado ou indisponível." } });
          return null;
        }
        if (frozen.subject && frozen.text) return { subject: frozen.subject, text: frozen.text };
        const notice = decodeNotice(current.payload);
        if (notice.kind === "weekly" && service && row.serviceDate) {
          const date = dateKey(row.serviceDate);
          const unavailable = new Set((await availabilityConflicts(tx, date, date)).map(item => item.personId));
          notice.team = service.assignments.filter(item => !unavailable.has(item.personId));
        }
        const ids = referencedPeople(notice);
        const people = await tx.person.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
        const names = new Map(people.map(item => [item.id, item.name]));
        const areaRows = await tx.sectionSetting.findMany({ orderBy: [{ archived: "asc" }, { position: "asc" }] });
        const mail = renderNotice(notice, id => names.get(id) ?? "Voluntário removido", unsubscribeUrl(person?.id ?? admin!.id, !!admin),
          areaRows.map(row => ({ key: row.section, label: row.label || row.section })));
        if (!mail) {
          await tx.notificationLog.updateMany({ where, data: { status: "FAILED", leaseUntil: null, error: "Sem mudanças líquidas para avisar." } });
          return null;
        }
        await tx.notificationLog.updateMany({ where, data: { payload: { ...mail, people: ids } } });
        return mail;
      });
      if (!claim) continue;
      const status = await sendMail(row.recipient, claim, row.key);
      await db.notificationLog.updateMany({ where, data: { status, sentAt: new Date(), leaseUntil: null, error: null } });
      sent++;
    } catch {
      const failed = row.attempts + 1 >= 8;
      await db.notificationLog.updateMany({ where, data: {
        status: failed ? "FAILED" : "PENDING", leaseUntil: null,
        dueAt: new Date(Date.now() + Math.min(60, 2 ** row.attempts) * 60_000),
        error: "Falha no envio. Consulte a configuração do provedor.",
      } });
    }
  }
  return { processed: rows.length, sent };
}
