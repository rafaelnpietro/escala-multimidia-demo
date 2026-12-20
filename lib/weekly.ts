import { addDays, dbDate, localDate, TIME_ZONE } from "./calendar";
import type { Notice } from "./notification-content";

const localHour = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", hourCycle: "h23" });

export function fridayService(now: Date) {
  const today = localDate(now);
  return dbDate(today).getUTCDay() === 5 && Number(localHour.format(now)) >= 20 ? addDays(today, 2) : null;
}

type Team = Extract<Notice, { kind: "weekly" }>["team"];
type Recipient = { id: string; email: string | null };
export function weeklyNotices(date: string, team: Team, recipients: Recipient[], resend?: string) {
  const type = resend ? "WEEKLY_RESEND" : "WEEKLY_REMINDER";
  return recipients.flatMap(({ id, email }) => email ? [{
    key: [type, date, id, ...(resend ? [resend] : [])].join("/"),
    type, personId: id, recipient: email,
    notice: { kind: "weekly", date, personId: id, team } satisfies Notice,
  }] : []);
}

type Store = {
  get: (date: string) => Promise<{ cancelled: boolean; locked: boolean; team: Team } | null>;
  recipients: () => Promise<Recipient[]>;
  insertOnce: (messages: ReturnType<typeof weeklyNotices>) => Promise<number>;
  lock: (date: string) => Promise<void>;
};

export async function queueWeekly(store: Store, date: string, resend?: string) {
  const service = await store.get(date);
  if (!service || service.cancelled || (resend && !service.locked)) return { queued: 0, valid: false };
  if (service.locked && !resend) return { queued: 0, valid: true };
  const queued = await store.insertOnce(weeklyNotices(date, service.team, await store.recipients(), resend));
  if (!resend) await store.lock(date);
  return { queued, valid: true };
}
