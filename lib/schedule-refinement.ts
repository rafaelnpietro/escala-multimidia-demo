import { addDays, dbDate } from "./calendar";
import { eligible, slotKey, type Assignment, type Person, type Service } from "./schedule";

const weeks = (from: string, to: string) => (+dbDate(to) - +dbDate(from)) / 604_800_000;
const improves = (next: number[], current: number[]) => {
  const first = next.findIndex((value, i) => value !== current[i]);
  return first >= 0 && next[first] < current[first];
};

// Ajusta só atribuições novas. O pareamento do domingo já preservou o máximo de vagas válidas.
export function refineNewAssignments(assignments: Assignment[], people: Person[], existing: Assignment[], services: Service[], today: string) {
  const original = new Map(existing.map(item => [slotKey(item), item.personId]));
  const locked = new Set(services.filter(service => service.locked).map(service => service.date));
  const editable = (item: Assignment) => item.date >= today && !locked.has(item.date) &&
    item.source === "AUTO" && !item.pinned && original.get(slotKey(item)) !== item.personId;
  const byDay = new Map<string, Set<string>>();
  for (const item of assignments) {
    const used = byDay.get(item.date) ?? new Set<string>();
    used.add(item.personId);
    byDay.set(item.date, used);
  }

  for (const section of new Set(assignments.map(item => item.section))) {
    const members = people.filter(person => person.active && person.sections.includes(section));
    if (members.length < 2) continue;
    const memberById = new Map(members.map(person => [person.id, person]));
    const sectionRows = assignments.filter(item => item.section === section).sort((a, b) => a.date.localeCompare(b.date));
    const years = [...new Set(sectionRows.filter(editable).map(item => item.date.slice(0, 4)))];
    for (const year of years) {
      const rows = sectionRows.filter(item => item.date.startsWith(year));
      const candidates = rows.filter(editable);
      const previous = new Set(sectionRows.filter(item => item.date === addDays(rows[0].date, -7)).map(item => item.personId));
      const next = new Set(sectionRows.filter(item => item.date === addDays(rows.at(-1)!.date, 7)).map(item => item.personId));
      function score() {
        const dates = new Map(members.map(person => [person.id, [] as string[]]));
        for (const item of rows) dates.get(item.personId)?.push(item.date);
        const loads = [...dates.values()].map(values => values.length);
        let repeats = 0, gaps = 0;
        for (const [id, values] of dates) {
          if (!values.length) continue;
          repeats += Number(previous.has(id) && values[0] === rows[0].date)
            + Number(next.has(id) && values.at(-1) === rows.at(-1)!.date);
          const points = [rows[0].date, ...values, rows.at(-1)!.date];
          for (let i = 1; i < points.length; i++) {
            const distance = weeks(points[i - 1], points[i]);
            if (i > 1 && i < points.length - 1 && distance === 1) repeats++;
            gaps += distance ** 2;
          }
        }
        return [Math.max(...loads) - Math.min(...loads), loads.reduce((total, count) => total + count ** 2, 0), repeats, gaps];
      }
      let best = score();
      for (let pass = 0; pass < 4; pass++) {
        let changed = false;
        for (const item of candidates) {
          const used = byDay.get(item.date)!;
          for (const person of members) {
            if (used.has(person.id) || !eligible(person, item) || original.get(slotKey(item)) === person.id) continue;
            const former = item.personId;
            item.personId = person.id;
            const candidate = score();
            if (improves(candidate, best)) {
              best = candidate; changed = true; used.delete(former); used.add(person.id);
            } else item.personId = former;
          }
        }
        for (const item of candidates) {
          const tomorrow = addDays(item.date, 7);
          for (const other of candidates) {
            if (other.date !== tomorrow || item.personId === other.personId) continue;
            const first = item.personId, second = other.personId;
            const usedFirst = byDay.get(item.date)!, usedSecond = byDay.get(other.date)!;
            if (usedFirst.has(second) || usedSecond.has(first) || original.get(slotKey(item)) === second ||
              original.get(slotKey(other)) === first || !eligible(memberById.get(first), other) || !eligible(memberById.get(second), item)) continue;
            item.personId = second; other.personId = first;
            const candidate = score();
            if (improves(candidate, best)) {
              best = candidate; changed = true;
              usedFirst.delete(first); usedFirst.add(second);
              usedSecond.delete(second); usedSecond.add(first);
            } else { item.personId = first; other.personId = second; }
          }
        }
        if (!changed) break;
      }
    }
  }
}
