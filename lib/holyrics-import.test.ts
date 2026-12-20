import { expect, it } from "vitest";
import { parseHolyrics } from "./holyrics-import";
import { repeatedLyrics } from "./worship-songs";

it("preserva as estrofes do Holyrics File JSON e aceita músicas sem autor", () => {
  const rows = [
    { title: "Canção de teste", author: "Autora", lyrics: { paragraphs: [{ text: "Verso 1\nVerso 2" }, { text: "Refrão" }] } },
    { title: "Sem crédito", artist: "Intérprete", lyrics: "Outra letra" },
  ];
  const result = parseHolyrics(Buffer.from(JSON.stringify(rows)), "exportacao.json");
  expect(result.songs).toEqual([{ title: "Canção de teste", author: "Autora", lyrics: "Verso 1\nVerso 2\n\nRefrão" },
    { title: "Sem crédito", author: "", lyrics: "Outra letra" }]);
  expect(result.issues).toEqual(["Sem crédito — Informe o autor da música."]);
});

it("reconhece cópias com diferenças de formatação e repetição de refrão", () => {
  const verse = "Na manhã de sol, ouvimos o som de muitas vozes reunidas";
  const chorus = "Cantamos juntos ao som de muitas vozes reunidas";
  expect(repeatedLyrics(verse, "NA MANHA DE SOL,\nouvimos o som de muitas vozes reunidas")).toBe(true);
  expect(repeatedLyrics(verse + "\n" + chorus, chorus + "\n" + verse + "\n" + chorus)).toBe(true);
  expect(repeatedLyrics(verse, "Na manhã de sol, seguimos por estradas cobertas de flores")).toBe(false);
});

it("lê blocos de um TXT em lote sem misturar metadados ou letras", () => {
  const input = [
    "--title--", "Primeira", "Artista: Cantora", "Tom: D", "", "Primeira estrofe", "--extras--", "Autor: Joana", "Campo extra",
    "Título: Segunda", "Autor: Pedro", "Letra:", "Segunda estrofe", "", "Refrão",
  ].join("\r\n");
  expect(parseHolyrics(Buffer.from(input), "lote.txt")).toEqual({
    songs: [
      { title: "Primeira", author: "Joana", lyrics: "Primeira estrofe" },
      { title: "Segunda", author: "Pedro", lyrics: "Segunda estrofe\n\nRefrão" },
    ], issues: [],
  });
});
