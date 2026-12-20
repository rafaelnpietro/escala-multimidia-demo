import { z } from "zod";

export const songSchema = z.object({
  title: z.string().trim().min(1, "Informe o título da música.").max(200, "O título pode ter até 200 caracteres."),
  author: z.string().trim().min(1, "Informe o autor da música.").max(250, "O autor pode ter até 250 caracteres."),
  lyrics: z.string().trim().min(1, "Informe a letra da música.").max(20_000, "A letra pode ter até 20 mil caracteres."),
});

export function normalizeSongText(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim().replace(/\s+/g, " ");
}

export function songCatalogKey(title: string, author: string) {
  return JSON.stringify([normalizeSongText(title), normalizeSongText(author)]);
}

export function songVersionPrefix(catalogKey: string) {
  return catalogKey.slice(0, -1).replace(/[\\%_]/g, "\\$&") + ",";
}

function lyricPairs(words: string[]) {
  return new Set(words.slice(1).map((word, index) => words[index] + " " + word));
}

// Compare versions only after matching the normalized title and author.
export function repeatedLyrics(first: string, second: string) {
  const a = normalizeSongText(first);
  const b = normalizeSongText(second);
  if (a === b) return true;

  const words = (value: string) => value.match(/[\p{L}\p{N}]+/gu) ?? [];
  const firstPairs = lyricPairs(words(a));
  const secondPairs = lyricPairs(words(b));
  const smaller = Math.min(firstPairs.size, secondPairs.size);
  if (smaller < 6) return false;

  // Ignore repeated choruses and allow small transcription differences.
  const shared = [...firstPairs].filter(pair => secondPairs.has(pair)).length;
  const total = firstPairs.size + secondPairs.size - shared;
  return shared / smaller >= 0.85 && shared / total >= 0.65;
}
