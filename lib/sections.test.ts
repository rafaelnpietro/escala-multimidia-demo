import { describe, expect, it } from "vitest";
import { renderNotice } from "./notification-content";
import { generateSchedule } from "./schedule";
import { areaKeyFor } from "./sections";

describe("áreas configuráveis", () => {
  it("gera chaves estáveis e sem colisão a partir do nome", () => {
    expect(areaKeyFor("Iluminação", [])).toBe("ILUMINACAO");
    expect(areaKeyFor("Câmera 2 / Vídeo", ["CAMERA_2_VIDEO"])).toBe("CAMERA_2_VIDEO_2");
    expect(areaKeyFor("!!", [])).toBe("AREA");
  });

  it("escala uma área nova e ignora áreas com 0 vagas", () => {
    const today = "2027-01-03";
    const people = [
      { id: "ana", name: "Ana", active: true, sections: ["ILUMINACAO"], unavailable: [] },
      { id: "bia", name: "Bia", active: true, sections: ["SOM"], unavailable: [] },
    ];
    const result = generateSchedule({
      today, people, existing: [], settings: { SOM: 0, ILUMINACAO: 1 },
      services: [{ date: today, cancelled: false, locked: false }],
    });
    expect(result.assignments.map(item => [item.section, item.personId])).toEqual([["ILUMINACAO", "ana"]]);
    expect(result.vacancies).toEqual([]);
  });

  it("usa o nome cadastrado da área nos e-mails", () => {
    const mail = renderNotice({ kind: "weekly", date: "2027-01-03", personId: "ana",
      team: [{ personId: "ana", section: "ILUMINACAO" }, { personId: "bia", section: "SOM" }] },
    id => id === "ana" ? "Ana" : "Bia", "https://exemplo/descadastro",
    [{ key: "SOM", label: "Som" }, { key: "ILUMINACAO", label: "Iluminação" }]);
    expect(mail?.text).toContain("Sua seção: Iluminação");
    expect(mail?.text).toContain("Som: Bia");
  });
});
