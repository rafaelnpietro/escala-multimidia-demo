import type { Prisma } from "@prisma/client";
import { formatDate, formatMonth, type Section } from "./calendar";
import { appUrl } from "./mail-transport";
import type { Assignment, Slot } from "./schedule";

export type SlotChange = { slot: Slot; before: Assignment | null; after: Assignment | null };
export type ServiceChange = { date: string; before: { note: string; cancelled: boolean }; after: { note: string; cancelled: boolean } };
export type Changes = { slots: SlotChange[]; services: ServiceChange[]; vacancies: Slot[] };
export type PersonalChange = { date: string; section: Slot["section"]; delta: 1 | -1 };
type PersonalSchedule = { date: string; before: Section[]; after: Section[] };
type MonthlySchedule = { month: string; assignments: { date: string; section: Section }[] };
export type PersonalEvent = {
  changes: PersonalChange[];
  services: ServiceChange[];
  schedule?: PersonalSchedule[];
  monthlySchedule?: MonthlySchedule[];
};
export type Notice =
  | { kind: "person"; events: PersonalEvent[] }
  | { kind: "admin"; events: Changes[] }
  | { kind: "proposal"; id: string; events: Changes[] }
  | { kind: "availability"; conflicts: (Slot & { personId: string })[] }
  | { kind: "weekly"; date: string; personId: string; team: { personId: string; section: Slot["section"] }[] };

export const encodeNotice = (notice: Notice): Prisma.InputJsonValue => notice;
export const decodeNotice = (value: Prisma.JsonValue) => value as unknown as Notice;
/** Áreas na ordem de exibição, com seus nomes. Inclui áreas arquivadas para o histórico. */
export type AreaNames = { key: string; label: string }[];
const LEGACY_AREAS: AreaNames = [{ key: "SOM", label: "Som" }, { key: "DATA_SHOW", label: "Data show" }, { key: "TRANSMISSAO", label: "Transmissão" }];
let areas: AreaNames = LEGACY_AREAS;
const areaLabel = (section: Section) => areas.find(area => area.key === section)?.label ?? section;
const inAreaOrder = (sections: Iterable<Section>) => {
  const order = areas.map(area => area.key);
  return [...new Set(sections)].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
};
const label = (slot: Slot) => formatDate(slot.date) + " · " + areaLabel(slot.section) + " · vaga " + slot.slot;
function serviceText(change: ServiceChange) {
  const status = change.after.cancelled ? "Culto cancelado" : change.before.cancelled ? "Culto reativado" : "Observação alterada";
  return formatDate(change.date) + " · " + status + (change.after.note ? " · " + change.after.note : "");
}
function aggregateServices(changes: ServiceChange[]) {
  const combined = new Map<string, ServiceChange>();
  for (const change of changes) combined.set(change.date, { ...change, before: combined.get(change.date)?.before ?? change.before });
  return [...combined.values()].filter(change => change.before.note !== change.after.note || change.before.cancelled !== change.after.cancelled);
}

function sectionList(sections: Section[]) {
  return inAreaOrder(sections).map(areaLabel).join(" e ");
}

function personalScheduleText(sections: Section[]) {
  return sections.length ? "Escalado(a) em " + sectionList(sections) + "." : "Sem escala neste culto.";
}

function personalNoticeChanges(events: PersonalEvent[]) {
  const net = new Map<string, Map<Section, number>>();
  const schedule = new Map<string, PersonalSchedule>();
  const partialDates = new Set<string>();
  for (const event of events) {
    const snapshots = new Map(event.schedule?.map(day => [day.date, day]));
    for (const change of event.changes) {
      const sections = net.get(change.date) ?? new Map<Section, number>();
      sections.set(change.section, (sections.get(change.section) ?? 0) + change.delta);
      net.set(change.date, sections);
      if (!snapshots.has(change.date)) partialDates.add(change.date);
    }
    for (const day of snapshots.values()) schedule.set(day.date, { ...day, before: schedule.get(day.date)?.before ?? day.before });
  }
  const services = new Map(aggregateServices(events.flatMap(event => event.services)).map(change => [change.date, change]));
  const dates = [...new Set([...net.keys(), ...services.keys()])].sort();
  return dates.flatMap(date => {
    const sections = net.get(date);
    const changedSections = inAreaOrder(sections?.keys() ?? []).filter(section => sections?.get(section));
    const service = services.get(date);
    if (!changedSections.length && !service) return [];

    const lines = ["Culto de " + formatDate(date)];
    const day = schedule.get(date);
    if (changedSections.length && day && !partialDates.has(date)) {
      lines.push("Antes: " + personalScheduleText(day.before), "Depois: " + personalScheduleText(day.after));
    } else {
      for (const section of changedSections) {
        const added = (sections?.get(section) ?? 0) > 0;
        lines.push(areaLabel(section), "Antes: " + (added ? "Sem escala nesta seção." : "Escalado(a) nesta seção."),
          "Depois: " + (added ? "Escalado(a) nesta seção." : "Sem escala nesta seção."));
      }
    }
    if (service && service.before.cancelled !== service.after.cancelled) {
      lines.push("Situação do culto antes: " + (service.before.cancelled ? "Cancelado." : "Confirmado."),
        "Situação do culto depois: " + (service.after.cancelled ? "Cancelado." : "Confirmado."));
    }
    if (service && service.before.note !== service.after.note) {
      lines.push("Observação antes: " + (service.before.note || "Sem observação."),
        "Observação depois: " + (service.after.note || "Sem observação."));
    }
    return [{ date, lines }];
  });
}

function monthlyScheduleLines(events: PersonalEvent[], dates: string[]) {
  const schedules = new Map(events.flatMap(event => event.monthlySchedule ?? []).map(item => [item.month, item.assignments]));
  const months = [...new Set(dates.map(date => date.slice(0, 7)))];
  return months.flatMap(month => {
    const assignments = schedules.get(month);
    if (!assignments) return [];
    const services = new Map<string, Section[]>();
    for (const { date, section } of assignments) {
      const sections = services.get(date) ?? [];
      sections.push(section);
      services.set(date, sections);
    }
    const lines = [...services].sort(([first], [second]) => first.localeCompare(second))
      .map(([date, sections]) => "- " + formatDate(date) + " · " + sectionList(sections));
    if (!lines.length) lines.push("Você ficou sem cultos na escala deste mês.");
    return ["Sua escala de " + formatMonth(month), ...lines, ""];
  });
}

export function renderNotice(notice: Notice, name: (id: string) => string, unsubscribe: string, names: AreaNames = LEGACY_AREAS) {
  // renderNotice é síncrona: a variável do módulo vale só durante esta chamada.
  areas = names;
  try {
    return renderWithAreas(notice, name, unsubscribe);
  } finally {
    areas = LEGACY_AREAS;
  }
}

function renderWithAreas(notice: Notice, name: (id: string) => string, unsubscribe: string) {
  let subject: string, lines: string[];
  if (notice.kind === "person") {
    const changes = personalNoticeChanges(notice.events);
    if (!changes.length) return null;
    subject = "Sua escala de multimídia foi atualizada";
    return { subject, text: ["Olá! Uma alteração na sua escala foi aprovada.", "",
      ...changes.flatMap(change => [...change.lines, ""]), ...monthlyScheduleLines(notice.events, changes.map(change => change.date)),
      "Veja sua escala atualizada no site:", appUrl() + "/minha-escala", "", "Descadastro: " + unsubscribe].join("\n") };
  } else if (notice.kind === "admin" || notice.kind === "proposal") {
    subject = notice.kind === "proposal" ? "Mudança na escala aguardando aprovação" : "Resumo da escala de multimídia";
    const slots = new Map<string, SlotChange>();
    for (const change of notice.events.flatMap(event => event.slots)) {
      const key = label(change.slot);
      const previous = slots.get(key);
      slots.set(key, { ...change, before: previous ? previous.before : change.before });
    }
    lines = [...slots.values()].filter(change => JSON.stringify(change.before) !== JSON.stringify(change.after)).map(change => {
      const before = change.before ? name(change.before.personId) : "Sem responsável";
      const after = change.after ? name(change.after.personId) : "Sem responsável";
      const manual = change.before?.source === "MANUAL" && change.before.personId !== change.after?.personId;
      return label(change.slot) + ": " + before + " → " + after + (manual ? " · atribuição manual alterada" :
        change.after?.pinned ? " · atribuição fixa" : "");
    });
    lines.push(...aggregateServices(notice.events.flatMap(event => event.services)).map(serviceText));
    lines.push(...(notice.events.at(-1)?.vacancies ?? []).map(slot => "SEM RESPONSÁVEL · " + label(slot)));
    if (notice.kind === "proposal") {
      lines.unshift("Revise a proposta antes de publicar a mudança.", appUrl() + "/admin#proposta-" + notice.id, "");
    }
    if (!lines.length) return null;
  } else if (notice.kind === "availability") {
    subject = "Disponibilidade em conflito com a escala de multimídia";
    lines = notice.conflicts.map(item => label(item) + " · " + name(item.personId));
    lines.push("", "Confira os conflitos no painel e clique em Gerar / recalcular escala.", appUrl() + "/admin");
  } else {
    subject = "Sua escala de domingo · " + formatDate(notice.date);
    const sections = notice.team.filter(item => item.personId === notice.personId).map(item => item.section);
    lines = ["Data do culto: " + formatDate(notice.date),
      sections.length ? "Você está escalado para servir neste domingo.\nSua seção: " + sectionList(sections) :
        "Você está de folga da escala de multimídia neste domingo."];
    const others = notice.team.filter(item => item.personId !== notice.personId);
    if (others.length) lines.push("", sections.length ? "Quem serve com você:" : "Equipe do domingo:",
      ...others.map(item => areaLabel(item.section) + ": " + name(item.personId)));
    lines.push("", "Lembre-se de acessar Conteúdo do culto para conferir os avisos e o repertório deste domingo.",
      appUrl() + "/conteudo-do-culto?culto=" + encodeURIComponent(notice.date));
  }
  return { subject, text: [...lines, "", "Escala: " + appUrl() + "/escala", "Descadastro: " + unsubscribe].join("\n") };
}

export function referencedPeople(notice: Notice) {
  if (notice.kind === "availability") return [...new Set(notice.conflicts.map(item => item.personId))];
  if (notice.kind === "weekly") return notice.team.map(person => person.personId);
  if (notice.kind === "admin" || notice.kind === "proposal") return [...new Set(notice.events.flatMap(event => event.slots.flatMap(change =>
    [change.before?.personId, change.after?.personId].filter((id): id is string => !!id))))];
  return [];
}
