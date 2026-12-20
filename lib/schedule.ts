import { balanceAssignments } from "./schedule-balance";
import { refineNewAssignments } from "./schedule-refinement";
import { addDays, type Section } from "./calendar";

export type Person = { id: string; name: string; active: boolean; sections: Section[]; unavailable: string[] };
export type Service = { date: string; cancelled: boolean; locked: boolean; lockedSlots?: string[] };
export type Slot = { date: string; section: Section; slot: number };
export type Rebalance = boolean | readonly Slot[];
export type Assignment = Slot & { personId: string; source: "AUTO" | "MANUAL"; pinned: boolean };
// Vagas por domingo de cada área ativa, na ordem de exibição.
export type Settings = Record<Section, number>;
export const slotKey = (slot: Slot) => [slot.date, slot.section, slot.slot].join("/");
export const eligible = (person: Person | undefined, slot: Slot) =>
  !!person?.active && person.sections.includes(slot.section) && !person.unavailable.includes(slot.date);
export const serviceSlots = (date: string, settings: Settings): Slot[] =>
  Object.keys(settings).flatMap(section => Array.from({ length: settings[section] }, (_, slot) => ({ date, section, slot: slot + 1 })));

type Edge = { to: number; cost: number; capacity: number; reverse: number };

// Cada caminho residual preenche mais uma vaga, inclusive por meio de uma troca no mesmo culto.
function match(costs: (number | null)[][], people: number) {
  const sink = 1 + costs.length + people;
  const graph: Edge[][] = Array.from({ length: sink + 1 }, () => []);
  function add(from: number, to: number, cost: number) {
    const edge = { to, cost, capacity: 1, reverse: graph[to].length };
    graph[to].push({ to: from, cost: -cost, capacity: 0, reverse: graph[from].length });
    graph[from].push(edge);
    return edge;
  }
  const choices = costs.map((row, index) => {
    add(0, index + 1, 0);
    return row.map((cost, person) => cost === null ? null : add(index + 1, 1 + costs.length + person, cost));
  });
  for (let index = 0; index < people; index++) add(1 + costs.length + index, sink, 0);
  while (true) {
    const distance = graph.map(() => Infinity);
    const previous = new Map<number, [number, Edge]>();
    const queue = [0];
    const queued = new Set(queue);
    distance[0] = 0;
    for (let i = 0; i < queue.length; i++) {
      const from = queue[i];
      queued.delete(from);
      for (const edge of graph[from]) {
        const next = distance[from] + edge.cost;
        if (!edge.capacity || next >= distance[edge.to]) continue;
        distance[edge.to] = next;
        previous.set(edge.to, [from, edge]);
        if (!queued.has(edge.to)) { queued.add(edge.to); queue.push(edge.to); }
      }
    }
    if (!previous.has(sink)) break;
    for (let node = sink; node !== 0;) {
      const [from, edge] = previous.get(node)!;
      edge.capacity--;
      graph[node][edge.reverse].capacity++;
      node = from;
    }
  }
  return choices.map(row => row.findIndex(edge => edge?.capacity === 0));
}

export function generateSchedule(input: {
  today: string; services: Service[]; people: Person[]; existing: Assignment[]; settings: Settings; rebalance?: Rebalance;
}) {
  const { today, existing, settings } = input;
  const people = [...input.people].sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id));
  const byId = new Map(people.map(person => [person.id, person]));
  const bySlot = new Map(existing.map(item => [slotKey(item), item]));
  const assignments = existing.filter(item => item.date < today).sort((a, b) => a.date.localeCompare(b.date));
  const vacancies: Slot[] = [];
  const services = [...input.services].sort((a, b) => a.date.localeCompare(b.date));
  for (const service of services) {
    if (service.date < today || service.cancelled) continue;
    const slots = serviceSlots(service.date, settings);
    if (service.locked) {
      for (const item of existing.filter(item => item.date === service.date)) {
        if (!slots.some(slot => slotKey(slot) === slotKey(item))) {
          slots.push({ date: item.date, section: item.section, slot: item.slot });
        }
      }
    }
    const fixed = new Map<string, Assignment>();
    const used = new Set<string>();
    for (const slot of slots) {
      const current = bySlot.get(slotKey(slot));
      if (current && (service.locked || current.pinned || current.source === "MANUAL")
        && eligible(byId.get(current.personId), slot) && !used.has(current.personId)) {
        fixed.set(slotKey(slot), current);
        used.add(current.personId);
      }
    }
    const open = slots.filter(slot => !fixed.has(slotKey(slot)));
    const candidates = people.filter(person => !used.has(person.id));
    const calendarYear = service.date.slice(0, 4);
    const stats = new Map<string, { count: number; last: string }>();
    for (const item of assignments) {
      const key = item.section + "/" + item.personId;
      const stat = stats.get(key) ?? { count: 0, last: "" };
      if (item.date.startsWith(calendarYear)) stat.count++;
      stat.last = item.date;
      stats.set(key, stat);
    }
    const previous = addDays(service.date, -7);
    const scale = Math.max(open.length, 1) + 1;
    const gapWeight = (candidates.length + 1) * scale;
    const repeatWeight = gapWeight * 54 * scale;
    const countWeight = repeatWeight * 2 * scale;
    const preserveWeight = countWeight * 54 * scale;
    const dates = [...new Set(assignments.map(item => item.date))].slice(-53).reverse();
    const matches = match(open.map(slot => candidates.map((person, index) => {
      const current = bySlot.get(slotKey(slot));
      if (!eligible(person, slot) || (service.locked && !current && !service.lockedSlots?.includes(slotKey(slot)))) return null;
      const stat = stats.get(slot.section + "/" + person.id) ?? { count: 0, last: "" };
      const recency = dates.includes(stat.last) ? 53 - dates.indexOf(stat.last) : 0;
      return (current?.personId === person.id ? 0 : preserveWeight)
        + stat.count * countWeight + Number(stat.last === previous) * repeatWeight
        + recency * gapWeight + index;
    })), candidates.length);
    assignments.push(...fixed.values());
    open.forEach((slot, index) => {
      const person = candidates[matches[index]];
      if (!person) { vacancies.push(slot); return; }
      const current = bySlot.get(slotKey(slot));
      assignments.push(current?.personId === person.id ? { ...current } : { ...slot, personId: person.id, source: "AUTO", pinned: false });
    });
  }
  refineNewAssignments(assignments, people, existing, services, today);
  if (input.rebalance) balanceAssignments(assignments, people, existing, services, today,
    input.rebalance === true ? undefined : input.rebalance);
  return { assignments: assignments.sort((a, b) => slotKey(a).localeCompare(slotKey(b))), vacancies };
}
