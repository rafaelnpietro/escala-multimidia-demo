import { dbDate, dateKey, localDate } from "./calendar";
import type { Tx } from "./db";

export async function availabilityConflicts(tx: Tx, from: string, through?: string) {
  const rows = await tx.assignment.findMany({
    where: { serviceDate: { gte: dbDate(from), ...(through && { lte: dbDate(through) }) }, service: { cancelled: false } },
    select: {
      serviceDate: true, section: true, slot: true, personId: true,
      person: { select: { name: true, active: true, sections: { select: { section: true } },
        unavailable: { where: { date: { gte: dbDate(from), ...(through && { lte: dbDate(through) }) } }, select: { date: true } } } },
    },
    orderBy: [{ serviceDate: "asc" }, { section: "asc" }, { slot: "asc" }],
  });
  return rows.flatMap(({ serviceDate, person, ...slot }) => {
    if (person.active && person.sections.some(row => row.section === slot.section) &&
      !person.unavailable.some(row => +row.date === +serviceDate)) return [];
    return [{ ...slot, date: dateKey(serviceDate), name: person.name }];
  });
}

export async function conflictingSundaysByMonth(tx: Tx, today = localDate()) {
  const dates = new Set((await availabilityConflicts(tx, today)).map(item => item.date));
  const months = new Map<string, number>();
  for (const date of dates) {
    const month = date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + 1);
  }
  return months;
}
