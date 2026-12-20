import { eligible, slotKey, type Assignment, type Person, type Service, type Slot } from "./schedule";

type Move = { item: Assignment; to: string };
type Score = [balance: number, priority: number, changes: number];

function improves(next: Score, previous: Score) {
  const first = next.findIndex((value, index) => value !== previous[index]);
  return first >= 0 && next[first] < previous[first];
}

export function balanceAssignments(assignments: Assignment[], people: Person[], existing: Assignment[], services: Service[], today: string,
  affected?: readonly Slot[],
) {
  const original = new Map(existing.map(item => [slotKey(item), item.personId]));
  const locked = new Set(services.filter(service => service.locked).map(service => service.date));
  const groupFor = ({ date, section }: Slot) => date.slice(0, 7) + "/" + section;
  const affectedGroups = new Set(affected?.map(groupFor));
  const firstMonthBySection = new Map<Slot["section"], string>();
  for (const { date, section } of affected ?? []) {
    const month = date.slice(0, 7);
    if (month < (firstMonthBySection.get(section) ?? "9999-99")) firstMonthBySection.set(section, month);
  }
  const groups = [...new Set(assignments.filter(item => item.date >= today && (!affected ||
    item.date.slice(0, 7) >= (firstMonthBySection.get(item.section) ?? "9999-99"))).map(groupFor))].sort();
  const byDate = new Map<string, Set<string>>();
  for (const item of assignments) {
    const used = byDate.get(item.date) ?? new Set<string>();
    used.add(item.personId);
    byDate.set(item.date, used);
  }
  for (const group of groups) {
    const [month, section] = group.split("/");
    const rows = assignments.filter(item => groupFor(item) === group);
    const editable = rows.filter(item => item.date >= today && item.source === "AUTO" && !item.pinned && !locked.has(item.date));
    if (!editable.length) continue;
    const monthly = new Map<string, number>();
    const accumulated = new Map<string, number>();
    const adjust = (map: Map<string, number>, id: string, delta: number) => map.set(id, (map.get(id) ?? 0) + delta);
    for (const item of rows) adjust(monthly, item.personId, 1);
    for (const item of assignments) {
      if (item.section === section && item.date.startsWith(month.slice(0, 4)) && item.date.slice(0, 7) <= month) {
        adjust(accumulated, item.personId, 1);
      }
    }
    const options = editable.map(item => ({ item, eligiblePeople: people.filter(person => eligible(person, item)) }));
    const score = ({ item, to }: Move): Score => {
      const from = item.personId;
      // Diferença da soma dos quadrados ao transferir uma escala de uma pessoa para outra.
      const delta = (counts: Map<string, number>, a: string, b: string) => 2 * ((counts.get(b) ?? 0) - (counts.get(a) ?? 0) + 1);
      const prior = original.get(slotKey(item));
      const monthDelta = delta(monthly, from, to), yearDelta = delta(accumulated, from, to);
      const changes = Number(prior === from) - Number(prior === to);
      // No mês afetado, corrija a divisão local primeiro. Nos seguintes, compense o histórico quando melhorar o conjunto.
      return affectedGroups.has(group) ? [monthDelta, yearDelta, changes] : [monthDelta + yearDelta, yearDelta, changes];
    };
    const apply = ({ item, to }: Move) => {
      const from = item.personId;
      adjust(monthly, from, -1);
      adjust(monthly, to, 1);
      adjust(accumulated, from, -1);
      adjust(accumulated, to, 1);
      const used = byDate.get(item.date)!;
      used.delete(from);
      used.add(to);
      item.personId = to;
    };
    while (true) {
      const moves = options.flatMap(({ item, eligiblePeople }) => eligiblePeople
        .filter(person => !byDate.get(item.date)!.has(person.id)).map(person => ({ item, to: person.id })));
      let best: Score = [0, 0, 0], selected: Move[] = [];
      for (const move of moves) {
        const candidate = score(move);
        if (improves(candidate, best)) { best = candidate; selected = [move]; }
      }
      if (!selected.length) {
        // Procura uma segunda troca em outro domingo quando a substituição direta não melhora a divisão.
        const byPerson = new Map<string, Move[]>();
        for (const move of moves) {
          const group = byPerson.get(move.item.personId) ?? [];
          group.push(move);
          byPerson.set(move.item.personId, group);
        }
        for (const move of moves) {
          const following = byPerson.get(move.to);
          if (!following) continue;
          const first = score(move), from = move.item.personId;
          apply(move);
          for (const next of following) {
            if (next.item.date === move.item.date) continue;
            const second = score(next);
            const candidate: Score = [first[0] + second[0], first[1] + second[1], first[2] + second[2]];
            if (improves(candidate, best)) { best = candidate; selected = [move, next]; }
          }
          apply({ item: move.item, to: from });
        }
      }
      if (!selected.length) break;
      for (const move of selected) apply(move);
    }
  }
}
