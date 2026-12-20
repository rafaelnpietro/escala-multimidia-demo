import { type Assignment as DbAssignment, type PrismaClient } from "@prisma/client";
import { dbDate, dateKey, localDate, sundays } from "./calendar";
import { readAreas } from "./sections";
import { type Tx } from "./db";
import { generateSchedule, slotKey, type Assignment, type Rebalance, type Settings } from "./schedule";

export const asAssignment = ({ serviceDate, ...item }: DbAssignment): Assignment => ({ ...item, date: dateKey(serviceDate) });
export async function throughYear(tx: Tx, today = localDate()) {
  return Math.max(Number(today.slice(0, 4)), (await tx.scheduleSetting.findUnique({ where: { id: 1 } }))?.throughYear ?? 0);
}
export async function settingsFor(tx: Tx): Promise<Settings> {
  return Object.fromEntries((await readAreas(tx)).map(area => [area.key, area.slots])) as Settings;
}
export async function compute(tx: Tx, today = localDate(), rebalance: Rebalance = false) {
  const end = (await throughYear(tx, today)) + "-12-31";
  const dates = sundays(today, end);
  const settings = await settingsFor(tx);
  if (dates.length) await tx.service.createMany({ data: dates.map(date => ({ date: dbDate(date) })), skipDuplicates: true });
  const services = await tx.service.findMany({ where: { date: { gte: dbDate(today), lte: dbDate(end) } } });
  const existing = (await tx.assignment.findMany({ where: { serviceDate: { lte: dbDate(end) } } })).map(asAssignment);
  const people = (await tx.person.findMany({ include: { sections: true, unavailable: true } })).map(person => ({
    ...person, sections: person.sections.map(row => row.section), unavailable: person.unavailable.map(row => dateKey(row.date)),
  }));
  const result = generateSchedule({ today, settings, people, existing, rebalance, services: services.map(service => ({ ...service, date: dateKey(service.date) })) });
  const next = new Map(result.assignments.map(item => [slotKey(item), item]));
  const prior = new Map(existing.map(item => [slotKey(item), item]));
  const differs = (a: Assignment | undefined, b: Assignment) =>
    !a || a.personId !== b.personId || a.pinned !== b.pinned || a.source !== b.source;
  const stale = existing.filter(item => item.date >= today && (!next.has(slotKey(item)) || differs(next.get(slotKey(item)), item)));
  const fresh = result.assignments.filter(item => item.date >= today && differs(prior.get(slotKey(item)), item));
  if (stale.length) await tx.assignment.deleteMany({ where: { OR: stale.map(item => ({
    serviceDate: dbDate(item.date), section: item.section, slot: item.slot,
  })) } });
  if (fresh.length) await tx.assignment.createMany({ data: fresh.map(({ date, ...item }) => ({ ...item, serviceDate: dbDate(date) })) });
  return result;
}

async function scheduleRange(db: PrismaClient, today: string) {
  return {
    where: { date: { gte: dbDate(today.slice(0, 4) + "-01-01"), lte: dbDate((await throughYear(db, today)) + "-12-31") } },
    orderBy: { date: "asc" as const },
  };
}

export function scheduleMonths(services: { date: Date }[]) {
  return [...new Set(services.map(service => dateKey(service.date).slice(0, 7)))];
}

export async function readScheduleMonths(db: PrismaClient, today: string) {
  const services = await db.service.findMany({ ...await scheduleRange(db, today), select: { date: true } });
  return scheduleMonths(services);
}

export async function readSchedule(db: PrismaClient, today = localDate()) {
  return db.service.findMany({
    ...await scheduleRange(db, today),
    include: { assignments: { orderBy: { slot: "asc" }, include: { person: { select: { id: true, name: true } } } } },
  });
}
