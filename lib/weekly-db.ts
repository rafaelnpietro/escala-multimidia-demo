import { availabilityConflicts } from "./availability-conflicts";
import { dbDate } from "./calendar";
import { write } from "./db";
import { encodeNotice } from "./notification-content";
import { slotKey } from "./schedule";
import { asAssignment } from "./schedule-db";
import { queueWeekly } from "./weekly";

export function scheduleWeekly(date: string, now: Date, resend?: string) {
  return write(tx => queueWeekly({
    async get(day) {
      const service = await tx.service.findUnique({ where: { date: dbDate(day) },
        include: { assignments: { orderBy: [{ section: "asc" }, { slot: "asc" }], select: { personId: true, section: true } } } });
      if (!service) return null;
      const unavailable = new Set((await availabilityConflicts(tx, day, day)).map(item => item.personId));
      return { ...service, team: service.assignments.filter(item => !unavailable.has(item.personId)) };
    },
    recipients() {
      return tx.person.findMany({
        where: { active: true, pendingApproval: false, email: { not: null }, consentAt: { not: null }, sections: { some: {} } },
        select: { id: true, email: true },
      });
    },
    async insertOnce(messages) {
      if (!messages.length) return 0;
      const result = await tx.notificationLog.createMany({ skipDuplicates: true,
        data: messages.map(({ notice, ...message }) => ({ ...message, serviceDate: dbDate(date), dueAt: now, payload: encodeNotice(notice) })),
      });
      return result.count;
    },
    async lock(day) {
      const date = dbDate(day);
      const assignments = await tx.assignment.findMany({ where: { serviceDate: date } });
      await tx.service.update({ where: { date }, data: { locked: true, lockedSlots: assignments.map(item => slotKey(asAssignment(item))) } });
    },
  }, date, resend));
}
