import { describe, expect, it } from "vitest";
import { renderNotice, type PersonalChange } from "./notification-content";

const date = "2026-11-08";
const unsubscribe = "https://example.test/descadastro";
const getName = (id: string) => ({ a: "Bruno", b: "Diego" })[id] ?? "Voluntário";

describe("conteúdo dos avisos", () => {
  it("agrupa as mudanças de uma pessoa e descarta alterações que se anulam", () => {
    const change: PersonalChange = { date, section: "SOM", delta: 1 };
    expect(renderNotice({ kind: "person", events: [
      { changes: [change], services: [] }, { changes: [{ ...change, delta: -1 }], services: [] },
    ] }, getName, unsubscribe)).toBeNull();
    const mail = renderNotice({ kind: "person", events: [{
      changes: [{ ...change, delta: -1 }, { ...change, section: "DATA_SHOW" }], services: [],
    }] }, getName, unsubscribe);
    expect(mail?.text).toContain("Som\nAntes: Escalado(a) nesta seção.\nDepois: Sem escala nesta seção.");
    expect(mail?.text).toContain("Data show\nAntes: Sem escala nesta seção.\nDepois: Escalado(a) nesta seção.");
    expect(mail?.text).toContain(unsubscribe);
  });
  it("compara a escala pessoal de cada culto e aponta para Minha escala", () => {
    const nextDate = "2026-11-15";
    const mail = renderNotice({ kind: "person", events: [{
      changes: [{ date: nextDate, section: "SOM", delta: 1 }, { date, section: "SOM", delta: -1 }],
      services: [], schedule: [
        { date, before: ["SOM"], after: [] },
        { date: nextDate, before: ["TRANSMISSAO"], after: ["SOM", "TRANSMISSAO"] },
      ],
    }] }, getName, unsubscribe);
    expect(mail?.text).toContain("Culto de 08/11/2026\nAntes: Escalado(a) em Som.\nDepois: Sem escala neste culto.");
    expect(mail?.text).toContain("Culto de 15/11/2026\nAntes: Escalado(a) em Transmissão.\nDepois: Escalado(a) em Som e Transmissão.");
    expect(mail?.text).toMatch(/Veja sua escala atualizada no site:\n[^\n]+\/minha-escala/);
  });
  it("mostra a situação do culto e a observação anteriores e atuais", () => {
    const mail = renderNotice({ kind: "person", events: [{ changes: [], services: [{
      date, before: { cancelled: false, note: "Às 10h" }, after: { cancelled: true, note: "" },
    }] }] }, getName, unsubscribe);
    expect(mail?.text).toContain("Situação do culto antes: Confirmado.\nSituação do culto depois: Cancelado.");
    expect(mail?.text).toContain("Observação antes: Às 10h\nObservação depois: Sem observação.");
  });
  it("lista a escala final de cada mês afetado, inclusive quando ficar vazia", () => {
    const mail = renderNotice({ kind: "person", events: [{
      changes: [{ date, section: "SOM", delta: 1 }, { date: "2026-12-06", section: "SOM", delta: -1 }],
      services: [], monthlySchedule: [
        { month: "2026-11", assignments: [
          { date: "2026-11-29", section: "TRANSMISSAO" }, { date, section: "SOM" }, { date, section: "DATA_SHOW" },
        ] },
        { month: "2026-12", assignments: [] },
      ],
    }] }, getName, unsubscribe);
    expect(mail?.text).toContain("Sua escala de novembro de 2026\n- 08/11/2026 · Som e Data show\n- 29/11/2026 · Transmissão");
    expect(mail?.text).toContain("Sua escala de dezembro de 2026\nVocê ficou sem cultos na escala deste mês.");
  });
  it("mostra a data, o voluntário e a ação no aviso de conflito", () => {
    const mail = renderNotice({ kind: "availability", conflicts: [
      { date, section: "TRANSMISSAO", slot: 1, personId: "b" },
    ] }, getName, unsubscribe);
    expect(mail?.text).toContain("08/11/2026 · Transmissão · vaga 1 · Diego");
    expect(mail?.text).toContain("Gerar / recalcular escala");
  });
  it("mostra no lembrete a própria seção e os nomes dos demais", () => {
    const mail = renderNotice({ kind: "weekly", date, personId: "a",
      team: [{ personId: "a", section: "SOM" }, { personId: "b", section: "TRANSMISSAO" }],
    }, getName, unsubscribe);
    expect(mail?.text).toContain("Sua seção: Som");
    expect(mail?.text).toContain("Transmissão: Diego");
    expect(mail?.text).toContain("/conteudo-do-culto?culto=" + date);
    expect(mail?.text).not.toContain("Bruno");
  });
  it("avisa quem ficou de folga e mostra a equipe do domingo", () => {
    const mail = renderNotice({ kind: "weekly", date, personId: "c",
      team: [{ personId: "a", section: "SOM" }, { personId: "b", section: "TRANSMISSAO" }],
    }, getName, unsubscribe);
    expect(mail?.text).toContain("Você está de folga da escala de multimídia neste domingo.");
    expect(mail?.text).toContain("Som: Bruno");
    expect(mail?.text).toContain("Transmissão: Diego");
    expect(mail?.text).toContain("/conteudo-do-culto?culto=" + date);
  });
});
