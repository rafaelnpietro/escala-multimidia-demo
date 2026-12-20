import { z } from "zod";
import type { Tx } from "./db";
import type { PrismaClient } from "@prisma/client";

export type Area = { key: string; label: string; slots: number };
export type AreaLabels = Record<string, string>;
export const MAX_AREAS = 12;
export const MAX_SLOTS = 10;

export const areaKeySchema = z.string().regex(/^[A-Z0-9_]{1,40}$/, "Área inválida.");
export const areaLabelSchema = z.string().trim().min(2, "Informe o nome da área.").max(40, "O nome da área pode ter até 40 caracteres.");

/** Áreas em uso (não arquivadas), na ordem definida pela administração. */
export async function readAreas(tx: Tx | PrismaClient, { archived = false } = {}): Promise<Area[]> {
  const rows = await tx.sectionSetting.findMany({ where: { archived }, orderBy: [{ position: "asc" }, { label: "asc" }] });
  return rows.map(row => ({ key: row.section, label: row.label || row.section, slots: row.slots }));
}

/** Nomes de todas as áreas, inclusive arquivadas, para exibir o histórico. */
export async function readAreaLabels(tx: Tx | PrismaClient): Promise<AreaLabels> {
  const rows = await tx.sectionSetting.findMany({ select: { section: true, label: true } });
  return Object.fromEntries(rows.map(row => [row.section, row.label || row.section]));
}

export const labelOf = (labels: AreaLabels, key: string) => labels[key] ?? key;

export function areaKeyFor(label: string, taken: Iterable<string>) {
  const base = label.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "AREA";
  const used = new Set(taken);
  let key = base;
  for (let n = 2; used.has(key); n++) key = base + "_" + n;
  return key;
}
