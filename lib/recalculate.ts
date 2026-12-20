import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { digest } from "./auth";
import { dbDate, dateKey, localDate } from "./calendar";
import { write, type Tx } from "./db";
import { FormError } from "./form-result";
import { encodeNotice, type Changes, type PersonalEvent, type ServiceChange, type SlotChange } from "./notification-content";
import { enqueueChange, flushNotifications } from "./notifications";
import { eligible, serviceSlots, slotKey, type Assignment, type Rebalance, type Settings } from "./schedule";
import { asAssignment, compute, settingsFor } from "./schedule-db";

async function snapshot(tx: Tx, start: string) {
  const services = await tx.service.findMany({
    where: { date: { gte: dbDate(start) } }, include: { assignments: true }, orderBy: { date: "asc" },
  });
  const assignments = services.flatMap(service => service.assignments.map(asAssignment))
    .sort((a, b) => slotKey(a).localeCompare(slotKey(b)));
  // Ordena as chaves para que reordenar as áreas não invalide propostas pendentes.
  const settings = Object.fromEntries(Object.entries(await settingsFor(tx)).sort(([a], [b]) => a.localeCompare(b))) as Settings;
  const throughYear = (await tx.scheduleSetting.findUnique({ where: { id: 1 } }))?.throughYear ?? null;
  return {
    services: services.map(({ date, note, cancelled, locked, lockedSlots }) => ({
      date: dateKey(date), note, cancelled, locked, lockedSlots: [...lockedSlots].sort(),
    })),
    assignments, settings, throughYear,
  };
}

type Snapshot = Awaited<ReturnType<typeof snapshot>>;
export type ProposalPlan = {
  start: string;
  base: string;
  eligibility: string;
  diff: Changes;
  services: Snapshot["services"];
  settings: Settings | null;
  throughYear: number | null;
};

function slotDiff(old: Assignment[], next: Assignment[]): SlotChange[] {
  const before = new Map(old.map(item => [slotKey(item), item]));
  const after = new Map(next.map(item => [slotKey(item), item]));
  return [...new Set([...before.keys(), ...after.keys()])].sort().flatMap(key => {
    const a = before.get(key) ?? null, b = after.get(key) ?? null;
    if (a?.personId === b?.personId && a?.source === b?.source && a?.pinned === b?.pinned) return [];
    const { date, section, slot } = (a ?? b)!;
    return [{ slot: { date, section, slot }, before: a, after: b }];
  });
}

function planFor(start: string, before: Snapshot, next: Snapshot): Omit<ProposalPlan, "eligibility"> {
  const prior = new Map(before.services.map(service => [service.date, service]));
  const services = next.services.filter(service => JSON.stringify(service) !== JSON.stringify(prior.get(service.date)));
  const changes: ServiceChange[] = services.flatMap(({ date, note, cancelled }) => {
    const old = prior.get(date);
    const before = { note: old?.note ?? "", cancelled: old?.cancelled ?? false };
    return before.note !== note || before.cancelled !== cancelled
      ? [{ date, before, after: { note, cancelled } }] : [];
  });
  const occupied = new Set(next.assignments.map(slotKey));
  const vacancies = next.services.filter(service => !service.cancelled)
    .flatMap(service => serviceSlots(service.date, next.settings).filter(slot => !occupied.has(slotKey(slot))));
  return {
    start, base: digest(JSON.stringify(before)), services,
    settings: settingsChanged(before.settings, next.settings) ? next.settings : null,
    throughYear: before.throughYear !== next.throughYear ? next.throughYear : null,
    diff: { slots: slotDiff(before.assignments, next.assignments), services: changes, vacancies },
  };
}

function settingsChanged(before: Record<string, number>, next: Record<string, number>) {
  return [...new Set([...Object.keys(before), ...Object.keys(next)])].some(section => before[section] !== next[section]);
}

export async function stageSchedule(
  tx: Tx, cause: string, now: Date, mutation: (tx: Tx) => Promise<unknown>, rebalance: Rebalance = false,
) {
  const start = localDate(now);
  const before = await snapshot(tx, start);
  // O cálculo usa as mesmas tabelas da escala; desfaça seus efeitos antes de gravar a proposta.
  await tx.$executeRaw`SAVEPOINT schedule_preview`;
  await mutation(tx);
  await compute(tx, start, rebalance);
  const draft = planFor(start, before, await snapshot(tx, start));
  await tx.$executeRaw`ROLLBACK TO SAVEPOINT schedule_preview`;
  await tx.$executeRaw`RELEASE SAVEPOINT schedule_preview`;

  if (!draft.services.length && !draft.diff.slots.length && !draft.settings && !draft.throughYear) return false;
  const plan: ProposalPlan = { ...draft, eligibility: await eligibilityVersion(tx, draft.diff.slots) };
  // JSONB reordena chaves. Compare os campos primitivos estáveis ao reaproveitar uma proposta.
  const existing = await tx.scheduleProposal.findMany({ where: { reviewedAt: null, cause }, select: { plan: true } });
  if (existing.some(row => {
    const pending = row.plan as unknown as ProposalPlan;
    return pending.base === plan.base && pending.start === plan.start && pending.eligibility === plan.eligibility &&
      comparablePlan(pending) === comparablePlan(plan);
  })) return true;

  const proposal = await tx.scheduleProposal.create({ data: { cause, plan } });
  const admins = await tx.admin.findMany({ where: { alerts: true }, select: { id: true, email: true } });
  if (admins.length) await tx.notificationLog.createMany({ data: admins.map(admin => ({
    key: "SCHEDULE_APPROVAL/" + proposal.id + "/" + admin.id, type: "SCHEDULE_APPROVAL",
    recipient: admin.email, dueAt: now,
    payload: encodeNotice({ kind: "proposal", id: proposal.id, events: [plan.diff] }),
  })) });
  return true;
}

async function eligibilityVersion(tx: Tx, slots: SlotChange[]) {
  const assignments = slots.flatMap(({ before, after }) => [before, after].filter((item): item is Assignment => item !== null));
  if (!assignments.length) return "";
  const people = await tx.person.findMany({
    where: { id: { in: [...new Set(assignments.map(item => item.personId))] } },
    select: { id: true, name: true, active: true, sections: true, unavailable: true },
  });
  const byId = new Map(people.map(person => [person.id, {
    ...person, sections: person.sections.map(row => row.section), unavailable: person.unavailable.map(row => dateKey(row.date)),
  }]));
  return digest(JSON.stringify(assignments.map(item => eligible(byId.get(item.personId), item))));
}

function comparablePlan(plan: ProposalPlan) {
  return JSON.stringify([
    plan.services.map(service => [service.date, service.note, service.cancelled, service.locked, service.lockedSlots]),
    plan.diff.slots.map(({ slot, after }) => [slotKey(slot), after?.personId, after?.source, after?.pinned]),
    plan.settings && Object.keys(plan.settings).sort().map(section => [section, plan.settings![section]]), plan.throughYear,
  ]);
}

export function refreshSchedule(sendQueued = false) {
  revalidatePath("/");
  revalidatePath("/escala");
  revalidatePath("/controle-escala");
  revalidatePath("/minha-escala");
  revalidatePath("/admin");
  if (sendQueued) after(async () => { await flushNotifications({ urgent: true }); });
}

export async function recalculate(
  cause: string, mutation: (tx: Tx) => Promise<unknown>, { manual = false, profileChange = false } = {},
) {
  const now = new Date();
  const pending = await write(async tx => {
    // Descadastro e aprovação de cadastro têm efeito imediato sobre a conta.
    if (profileChange) await mutation(tx);
    return stageSchedule(tx, cause, now, profileChange ? async () => {} : mutation, manual);
  });
  refreshSchedule(pending);
  return pending;
}

export async function reviewSchedule(id: string, approve: boolean) {
  const now = new Date(), today = localDate(now);
  await write(async tx => {
    const proposal = await tx.scheduleProposal.findUnique({ where: { id } });
    if (!proposal || proposal.reviewedAt) throw new FormError("Esta proposta já foi analisada.");
    if (approve) {
      const plan = proposal.plan as unknown as ProposalPlan;
      const before = await snapshot(tx, plan.start);
      const stale = () => new FormError("A escala ou a disponibilidade mudou. Rejeite esta proposta e gere uma nova.");
      if (digest(JSON.stringify(before)) !== plan.base ||
          plan.services.some(service => service.date < today) || plan.diff.slots.some(({ slot }) => slot.date < today) ||
          await eligibilityVersion(tx, plan.diff.slots) !== plan.eligibility) throw stale();

      const replacements = plan.diff.slots.flatMap(({ after }) => after ? [after] : []);
      const changedSlots = new Set(plan.diff.slots.map(({ slot }) => slotKey(slot)));
      const published = [...before.assignments.filter(item => !changedSlots.has(slotKey(item))), ...replacements];
      const settings = plan.settings;
      if (settings) for (const [section, slots] of Object.entries(settings)) {
        await tx.sectionSetting.updateMany({ where: { section }, data: { slots } });
      }
      if (plan.throughYear !== null) {
        const throughYear = plan.throughYear;
        await tx.scheduleSetting.upsert({ where: { id: 1 }, create: { id: 1, throughYear }, update: { throughYear } });
      }
      for (const { date, ...data } of plan.services) {
        await tx.service.upsert({ where: { date: dbDate(date) }, create: { date: dbDate(date), ...data }, update: data });
      }
      if (plan.diff.slots.length) await tx.assignment.deleteMany({
        where: { OR: plan.diff.slots.map(({ slot: { date, ...slot } }) => ({ ...slot, serviceDate: dbDate(date) })) },
      });
      if (replacements.length) await tx.assignment.createMany({
        data: replacements.map(({ date, ...item }) => ({ ...item, serviceDate: dbDate(date) })),
      });
      await tx.scheduleChange.create({ data: { cause: proposal.cause, diff: plan.diff } });
      await notifyAffected(tx, plan.diff, before.assignments, published, now);
    }
    await tx.scheduleProposal.update({ where: { id }, data: { approved: approve, reviewedAt: now } });
  });
  refreshSchedule(approve);
}

async function notifyAffected(tx: Tx, diff: Changes, before: Assignment[], published: Assignment[], now: Date) {
  const events = new Map<string, PersonalEvent>();
  function eventFor(id: string) {
    const event = events.get(id) ?? { changes: [], services: [] };
    events.set(id, event);
    return event;
  }
  for (const { before, after, slot: { date, section } } of diff.slots) {
    if (before?.personId === after?.personId) continue;
    if (before) eventFor(before.personId).changes.push({ date, section, delta: -1 });
    if (after) eventFor(after.personId).changes.push({ date, section, delta: 1 });
  }
  const assigned = [...before, ...published];
  for (const change of diff.services) {
    for (const id of new Set(assigned.filter(item => item.date === change.date).map(item => item.personId))) {
      eventFor(id).services.push(change);
    }
  }
  const recipients = await tx.person.findMany({
    where: { id: { in: [...events.keys()] }, email: { not: null }, consentAt: { not: null } },
  });
  if (!recipients.length) return;

  const monthsByPerson = new Map(recipients.map(({ id }) => {
    const event = events.get(id)!;
    const months = [...new Set([...event.changes, ...event.services].map(item => item.date.slice(0, 7)))];
    return [id, months];
  }));
  const monthRanges = [...new Set([...monthsByPerson.values()].flat())].map(month => {
    const start = dbDate(month + "-01");
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    return { serviceDate: { gte: start, lt: end } };
  });
  const monthlyAssignments = await tx.assignment.findMany({
    where: { personId: { in: recipients.map(person => person.id) }, service: { cancelled: false }, OR: monthRanges },
    select: { personId: true, serviceDate: true, section: true },
  });
  for (const person of recipients) {
    const event = events.get(person.id)!;
    const net = new Map<string, number>();
    for (const item of event.changes) {
      const key = item.date + "/" + item.section;
      net.set(key, (net.get(key) ?? 0) + item.delta);
    }
    if (!event.services.length && ![...net.values()].some(Boolean)) continue;
    const sectionsFor = (assignments: Assignment[], date: string) => assignments
      .filter(item => item.personId === person.id && item.date === date).map(item => item.section);
    event.schedule = [...new Set(event.changes.map(change => change.date))].map(date => ({
      date, before: sectionsFor(before, date), after: sectionsFor(published, date),
    }));
    const personalAssignments = monthlyAssignments.filter(item => item.personId === person.id)
      .map(item => ({ date: dateKey(item.serviceDate), section: item.section }));
    event.monthlySchedule = monthsByPerson.get(person.id)!.map(month => ({
      month, assignments: personalAssignments.filter(item => item.date.startsWith(month)),
    }));
    await enqueueChange(tx, { id: person.id, email: person.email! }, { kind: "person", events: [event] }, true, now);
  }
}
