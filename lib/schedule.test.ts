import { describe, expect, it } from "vitest";
import { sundays } from "./calendar";
import { generateSchedule, type Assignment, type Person } from "./schedule";

const today = "2026-11-08";
const services = sundays(today, "2026-12-31").map(date => ({ date, cancelled: false, locked: false }));
const settings = { SOM: 1, DATA_SHOW: 1, TRANSMISSAO: 1 };
const person = (name: string, sections: Person["sections"], unavailable: string[] = []): Person =>
  ({ id: name, name, active: true, sections, unavailable });
const people = [
  person("Bruno", ["SOM"], ["2026-11-15"]), person("Hugo", ["SOM"], [today]),
  person("Diego", ["TRANSMISSAO"]), person("Joao", ["TRANSMISSAO"], [today, "2026-11-29"]),
  person("Carla", ["DATA_SHOW"], ["2026-11-15", "2026-11-22"]),
  person("Gabriela", ["DATA_SHOW"]), person("Iris", ["DATA_SHOW"]),
];
const pin: Assignment = { date: "2026-11-29", section: "DATA_SHOW", slot: 1, personId: "Carla", pinned: true, source: "MANUAL" };
const fixture = { today, services, settings, people, existing: [pin] };
describe("geração da escala", () => {
  it("reproduz a justiça da escala de novembro e dezembro e mantém o pin", () => {
    const result = generateSchedule(fixture);
    expect(result.vacancies).toEqual([]);
    expect(result.assignments).toHaveLength(24);
    expect(result.assignments).toContainEqual(pin);
    const counts = people.map(({ id }) => result.assignments.filter(item => item.personId === id).length);
    expect(counts.slice(0, 4)).toEqual([4, 4, 4, 4]);
    expect(counts.slice(4).sort()).toEqual([2, 3, 3]);
    expect(generateSchedule({ ...fixture, people: people.toReversed() })).toEqual(result);
  });
  it("preenche todas as vagas possíveis e nunca duplica um voluntário no mesmo culto", () => {
    const cross = person("Ana", ["SOM", "DATA_SHOW"]);
    const result = generateSchedule({ ...fixture, services: [services[0], { ...services[1], cancelled: true }],
      existing: [], people: [cross, person("Bia", ["SOM"]), person("Caio", ["TRANSMISSAO"], [today])] });
    expect(result.assignments.map(item => [item.section, item.personId])).toEqual([["DATA_SHOW", "Ana"], ["SOM", "Bia"]]);
    expect(result.vacancies).toEqual([{ date: today, section: "TRANSMISSAO", slot: 1 }]);
  });
  it("só altera o domingo afetado e preserva histórico, pin e domingos travados válidos", () => {
    const original = generateSchedule(fixture).assignments;
    const removed = original.find(item => item.date === "2026-11-22" && item.section === "DATA_SHOW")!;
    const result = generateSchedule({ ...fixture, today: "2026-11-15", existing: original,
      services: services.map(s => ({ ...s, locked: s.date === removed.date })),
      people: people.map(p => p.id === removed.personId ? { ...p, unavailable: [...p.unavailable, removed.date] } : p) });
    expect(result.assignments.filter(item => item.date !== removed.date)).toEqual(original.filter(item => item.date !== removed.date));
    expect(result.assignments.filter(item => item.date === removed.date && item.section !== removed.section))
      .toEqual(original.filter(item => item.date === removed.date && item.section !== removed.section));
    expect(result.assignments).not.toContainEqual(removed);
  });
  it("antecipa a escala de quem só pode no primeiro domingo para evitar repetição desnecessária", () => {
    const result = generateSchedule({ ...fixture, services: services.slice(0, 2), existing: [],
      settings: { SOM: 1, TRANSMISSAO: 0, DATA_SHOW: 0 },
      people: [person("Ana", ["SOM"]), person("Bia", ["SOM"], ["2026-11-15"])] });
    expect(result.assignments.map(a => a.personId)).toEqual(["Bia", "Ana"]);
  });
  it("no recálculo, troca um domingo adicional apenas quando necessário para equilibrar a carga", () => {
    const days = services.slice(0, 4);
    const existing: Assignment[] = days.map(({ date }, index) => ({
      date, section: "TRANSMISSAO", slot: 1, personId: index % 2 ? "Diego" : "Joao", source: "AUTO", pinned: false,
    }));
    existing[1] = { ...existing[1], source: "MANUAL", pinned: true };
    const input = { today, services: days, existing, rebalance: true,
      settings: { SOM: 0, DATA_SHOW: 0, TRANSMISSAO: 1 },
      people: [person("Joao", ["TRANSMISSAO"]), person("Diego", ["TRANSMISSAO"])] };
    expect(generateSchedule(input).assignments).toEqual(existing);

    input.people[0].unavailable = [today];
    const result = generateSchedule(input);
    expect(result.vacancies).toEqual([]);
    expect(result.assignments.map(item => item.personId)).toEqual(["Diego", "Diego", "Joao", "Joao"]);
    expect(result.assignments[1]).toEqual(existing[1]);
    expect(existing[3].personId).toBe("Diego");
    expect(generateSchedule({ ...input, existing: result.assignments })).toEqual(result);
  });
  it("ao cobrir uma indisponibilidade, equilibra a seção no mês sem mudar outros meses ou duplicar a pessoa no culto", () => {
    const days = sundays("2027-02-07", "2027-03-07").map(date => ({ date, cancelled: false, locked: false }));
    const existing: Assignment[] = days.map(({ date }, index) => ({
      date, section: "TRANSMISSAO", slot: 1, personId: index % 2 ? "Joao" : "Diego", source: "AUTO", pinned: false,
    }));
    const otherSection: Assignment = { date: "2027-02-14", section: "SOM", slot: 1,
      personId: "Diego", source: "MANUAL", pinned: true };
    existing.push(...days.map(({ date }) => date === otherSection.date ? otherSection :
      { ...otherSection, date, personId: "Bruno", source: "AUTO" as const, pinned: false }));
    const input = {
      today: "2027-02-07", services: days, existing,
      settings: { SOM: 1, DATA_SHOW: 0, TRANSMISSAO: 1 }, rebalance: [existing[2]],
      people: [person("Joao", ["TRANSMISSAO"]), person("Diego", ["SOM", "TRANSMISSAO"], ["2027-02-21"]), person("Bruno", ["SOM"])],
    };
    const result = generateSchedule(input);
    expect(result.assignments.filter(item => item.section === "TRANSMISSAO")
      .map(item => item.personId)).toEqual(["Diego", "Joao", "Joao", "Diego", "Diego"]);
    expect(result.assignments).toContainEqual(otherSection);
  });
  it("alterna pessoas igualmente disponíveis e repete quando só há uma opção", () => {
    const base = { ...fixture, settings: { SOM: 1, TRANSMISSAO: 0, DATA_SHOW: 0 }, existing: [] };
    const ana = person("Ana", ["SOM"]);
    const bia = person("Bia", ["SOM"], ["2026-11-15"]);
    expect(generateSchedule({ ...base, people: [ana, { ...bia, unavailable: [] }] }).assignments.map(a => a.personId))
      .toEqual(["Ana", "Bia", "Ana", "Bia", "Ana", "Bia", "Ana", "Bia"]);
    expect(generateSchedule({ ...base, people: [ana, bia], services: services.slice(0, 2), existing: [
      { date: today, personId: "Ana", section: "SOM", slot: 1, pinned: false, source: "MANUAL" },
    ] }).assignments.map(a => a.personId)).toEqual(["Ana", "Ana"]);
  });
  it("compensa no mês seguinte quando as vagas do mês afetado estão travadas", () => {
    const days = sundays("2027-02-07", "2027-03-28");
    const existing: Assignment[] = days.map((date, index) => ({
      date, section: "TRANSMISSAO", slot: 1, source: "AUTO", pinned: false,
      personId: index === 0 || index === 2 || index === 4 || index === 6 ? "Diego" : "Joao",
    }));
    const result = generateSchedule({
      today: days[0], services: days.map(date => ({ date, cancelled: false, locked: date.startsWith("2027-02") })),
      settings: { SOM: 0, DATA_SHOW: 0, TRANSMISSAO: 1 }, existing, rebalance: [existing[2]],
      people: [person("Joao", ["TRANSMISSAO"]), person("Diego", ["TRANSMISSAO"], ["2027-02-21"])],
    });
    expect(result.assignments.slice(0, 4).map(item => item.personId)).toEqual(["Diego", "Joao", "Joao", "Joao"]);
    expect(result.assignments.slice(4).filter(item => item.personId === "Diego")).toHaveLength(3);
    expect(result.assignments.slice(4).filter((item, index) => item.personId !== existing[index + 4].personId)).toHaveLength(1);
  });
});

describe("culto travado", () => {
  it("mantém a troca manual feita pela administração depois do travamento", () => {
    const date = services[0].date;
    const team: Person[] = [person("Joao", ["TRANSMISSAO"]), person("Diego", ["TRANSMISSAO"])];
    const swap: Assignment = { date, section: "TRANSMISSAO", slot: 1, personId: "Diego", source: "MANUAL", pinned: false };
    const result = generateSchedule({ today, settings: { TRANSMISSAO: 1 }, people: team, existing: [swap],
      services: [{ date, cancelled: false, locked: true, lockedSlots: [date + "/TRANSMISSAO/1"] }] });
    expect(result.assignments).toEqual([swap]);
  });
});
