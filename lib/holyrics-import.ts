import { createHash } from "node:crypto";
import { z } from "zod";
import { songSchema, normalizeSongText, songCatalogKey } from "./worship-songs";

type SongInput = { title: string; author: string; lyrics: string };

const importedSongSchema = songSchema.extend({ author: z.string().trim().max(250) });

export function importKeys(song: SongInput) {
  const base = songCatalogKey(song.title, song.author);
  const signature = JSON.stringify([song.title, song.author, song.lyrics]);
  const hash = createHash("sha256").update(signature).digest("hex");
  return { base, version: JSON.stringify([normalizeSongText(song.title), normalizeSongText(song.author), hash]) };
}

function decode(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

function record(value: unknown): Record<string, unknown> {
  return value && !Array.isArray(value) && typeof value === "object" ? value as Record<string, unknown> : {};
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function paragraphs(value: unknown) {
  return Array.isArray(value) ? value.map(item => text(record(item).text ?? item)).filter(Boolean).join("\n\n") : "";
}

function jsonSongs(content: string): SongInput[] {
  const payload: unknown = JSON.parse(content);
  const container = record(payload);
  const entries = Array.isArray(payload) ? payload : Array.isArray(container.songs) ? container.songs : [payload];
  return entries.map(value => {
    const item = record(value);
    return {
      title: text(item.title),
      author: Array.isArray(item.author) ? item.author.map(text).filter(Boolean).join(", ") : text(item.author),
      lyrics: text(item.lyrics) || text(record(item.lyrics).full_text) || paragraphs(record(item.lyrics).paragraphs) || paragraphs(item.paragraphs),
    };
  });
}

function txtSongs(content: string, filename: string): SongInput[] {
  const rows: SongInput[] = [];
  const initialTitle = filename.replace(/\.txt$/i, "");
  let title = "";
  let author = "";
  let lines: string[] = [];
  let extra = false;
  let pending: "title" | "author" | "ignore" | null = null;
  const finish = () => {
    const lyrics = lines.join("\n").trim();
    if (title || author || lyrics) rows.push({ title: title || initialTitle, author, lyrics });
    title = "";
    author = "";
    lines = [];
    extra = false;
  };
  for (const line of content.replace(/\r\n?/g, "\n").split("\n")) {
    const inline = /^\s*(?:##\s*)?(t[ií]tulo|title|autor(?:es)?|authors?|artista|artist|tom|key|ordem|order|letra|lyrics)\s*[:=]\s*(.*?)\s*$/iu.exec(line);
    const marker = /^\s*--\s*(t[ií]tulo|title|autor(?:es)?|authors?|artista|artist|tom|key|ordem|order|letra|lyrics|extras)\s*--\s*$/iu.exec(line);
    if (inline || marker) {
      pending = null;
      const field = normalizeSongText((inline ?? marker)![1]);
      const value = inline?.[2] ?? "";
      if (field === "title" || field === "titulo") {
        if (title || lines.some(line => !!line.trim())) finish();
        title = value;
        if (!inline) pending = "title";
      } else if (field.startsWith("author") || field.startsWith("autor")) {
        author = value;
        if (!inline) pending = "author";
      } else if (field === "extras") {
        extra = true;
      } else if (field === "lyrics" || field === "letra") {
        extra = false;
        if (value) lines.push(value);
      } else if (!inline) {
        pending = "ignore";
      }
      continue;
    }
    if (pending && line.trim()) {
      if (pending === "title") title = line.trim();
      if (pending === "author") author = line.trim();
      pending = null;
      continue;
    }
    if (!extra && !pending && !/^\s*(?:##|--|---+|===+)\s*$/.test(line)) lines.push(line);
  }
  finish();
  return rows;
}

export function parseHolyrics(bytes: Uint8Array, filename: string) {
  const extension = filename.split(".").at(-1)?.toLowerCase();
  if (extension !== "json" && extension !== "txt") throw new Error("Selecione um arquivo TXT ou JSON.");
  const content = decode(bytes);
  let rows: SongInput[];
  try {
    rows = extension === "json" ? jsonSongs(content) : txtSongs(content, filename);
  } catch {
    throw new Error("Não foi possível ler o JSON. Confira o modelo disponível na tela.");
  }
  if (!rows.length) throw new Error("O arquivo não contém músicas.");
  if (rows.length > 5000) throw new Error("Selecione um lote de até 5.000 músicas.");
  const songs: SongInput[] = [];
  const issues: string[] = [];
  rows.forEach((row, index) => {
    const parsed = importedSongSchema.safeParse(row);
    if (parsed.success) {
      songs.push(parsed.data);
      if (!parsed.data.author) issues.push(parsed.data.title + " \u2014 Informe o autor da m\u00fasica.");
    }
    else issues.push((row.title.slice(0, 140) || "Registro " + (index + 1)) + " — " + parsed.error.issues[0]?.message);
  });
  return { songs, issues };
}
