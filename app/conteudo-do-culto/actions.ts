"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { dbDate } from "@/lib/calendar";
import { write, type Tx } from "@/lib/db";
import { FormError, go, messageFor } from "@/lib/form-result";
import { importKeys } from "@/lib/holyrics-import";
import { dateSchema, idSchema } from "@/lib/validation";
import { verifyWorshipEdit, worshipAccess } from "@/lib/worship-access";
import { firstRetainedService } from "@/lib/worship-retention";
import { demoMode } from "@/lib/demo";
import { maxNoticeBytes, maxWorshipFiles, noticeFiles } from "@/lib/worship-files";
import { repeatedLyrics, songCatalogKey, songSchema, songVersionPrefix } from "@/lib/worship-songs";

const page = "/conteudo-do-culto";
type Change = (tx: Tx, serviceDate: Date) => Promise<void>;

async function writeWorship(date: string, area: "notices" | "songs", prepare: () => Change | Promise<Change>) {
  const access = await worshipAccess();
  if (!access?.[area]) throw new FormError("Sua conta não tem permissão para editar esta parte do culto.");
  const operation = await prepare();
  const serviceDate = dbDate(date);
  await write(async tx => {
    if (serviceDate < firstRetainedService()) throw new FormError("O prazo para editar este culto terminou.");
    await verifyWorshipEdit(tx, access, area);
    const service = await tx.service.findUnique({ where: { date: serviceDate }, select: { cancelled: true } });
    if (!service || service.cancelled) throw new FormError("Selecione um culto cadastrado e não cancelado.");
    await operation(tx, serviceDate);
  });
}

async function change(
  form: FormData,
  area: "notices" | "songs",
  prepare: () => Change | Promise<Change>,
  success: string,
) {
  const date = dateSchema.safeParse(form.get("date"));
  const path = date.success ? page + "?culto=" + date.data : page;
  try {
    if (!date.success) throw new FormError("Selecione um culto válido.");
    await writeWorship(date.data, area, prepare);
  } catch (error) {
    go(path, "error", messageFor(error));
  }
  go(path, "message", success);
}

const noticeTitle = z.string().trim().min(1, "Informe o título do aviso.").max(140, "O título pode ter até 140 caracteres.");
const noticeBody = z.string().trim().max(4000, "O aviso pode ter até 4.000 caracteres.");

export async function saveNotice(form: FormData) {
  return change(form, "notices", async () => {
    const id = form.has("noticeId") ? idSchema.parse(form.get("noticeId")) : null;
    const title = noticeTitle.parse(form.get("noticeTitle"));
    const body = noticeBody.parse(form.get("noticeBody") ?? "");
    // Na demonstração pública não guardamos arquivos enviados por visitantes.
    const attachments = demoMode ? [] : await noticeFiles(form);
    const remove = z.array(idSchema).max(maxWorshipFiles).parse(form.getAll("removeAttachment"));
    return async (tx, serviceDate) => {
      if (!id) {
        await tx.worshipNotice.create({ data: { serviceDate, title, body, attachments: { create: attachments } } });
        return;
      }
      const notice = await tx.worshipNotice.findUnique({
        where: { id, serviceDate }, select: { attachments: { select: { id: true, size: true } } },
      });
      if (!notice) throw new FormError("Este aviso não está disponível para o culto escolhido.");
      const keep = notice.attachments.filter(file => !remove.includes(file.id));
      if (keep.length + attachments.length > maxWorshipFiles) throw new FormError("Cada aviso pode ter até 5 anexos.");
      if (attachments.length && keep.reduce((n, f) => n + f.size, 0) + attachments.reduce((n, f) => n + f.size, 0) > maxNoticeBytes) {
        throw new FormError("Os anexos do aviso podem somar até 4 MB. Remova um anexo para liberar espaço.");
      }
      await tx.worshipNotice.update({
        where: { id }, data: { title, body, attachments: { deleteMany: { id: { in: remove } }, create: attachments } },
      });
    };
  }, "Aviso salvo.");
}

export async function deleteNotice(form: FormData) {
  return change(form, "notices", () => {
    const id = idSchema.parse(form.get("noticeId"));
    return async (tx, serviceDate) => {
      await tx.worshipNotice.deleteMany({ where: { id, serviceDate } });
    };
  }, "Aviso removido.");
}

async function addToSet(tx: Tx, serviceDate: Date, songIds: string[]) {
  const repertoire = await tx.worshipSetSong.findMany({
    where: { serviceDate }, select: { songId: true, position: true }, orderBy: { position: "desc" },
  });
  const existing = new Set(repertoire.map(song => song.songId));
  const last = repertoire[0]?.position ?? 0;
  const additions = songIds.filter(id => !existing.has(id));
  if (additions.length) await tx.worshipSetSong.createMany({
    data: additions.map((songId, index) => ({ serviceDate, songId, position: last + index + 1 })),
  });
}

export async function addSong(form: FormData) {
  return change(form, "songs", () => {
    const ids = [...new Set(z.array(idSchema).min(1, "Selecione uma música.").parse(form.getAll("songId")))];
    return async (tx, serviceDate) => {
      const count = await tx.worshipSong.count({ where: { id: { in: ids } } });
      if (count !== ids.length) throw new FormError("Uma das músicas selecionadas não está disponível.");
      await addToSet(tx, serviceDate, ids);
    };
  }, "Repertório do culto atualizado.");
}

function songFields(form: FormData) {
  return { title: form.get("songTitle"), author: form.get("songAuthor"), lyrics: form.get("songLyrics") };
}

function findSongVersions(tx: Tx, catalogKey: string) {
  return tx.worshipSong.findMany({
    where: { OR: [{ catalogKey }, { catalogKey: { startsWith: songVersionPrefix(catalogKey) } }] },
    select: { id: true, catalogKey: true, lyrics: true },
  });
}

export async function createSong(form: FormData) {
  return change(form, "songs", () => {
    const song = songSchema.parse(songFields(form));
    const catalogKey = songCatalogKey(song.title, song.author);
    return async (tx, serviceDate) => {
      const versions = await findSongVersions(tx, catalogKey);
      const known = versions.find(version => repeatedLyrics(version.lyrics, song.lyrics));
      if (versions.length && !known) {
        throw new FormError("Já existe uma música com esse título e autor. Selecione-a na biblioteca.");
      }
      const saved = known ?? await tx.worshipSong.create({ data: { ...song, catalogKey } });
      await addToSet(tx, serviceDate, [saved.id]);
    };
  }, "Música salva na biblioteca e adicionada ao culto.");
}

const editedSongSchema = songSchema.extend({ author: z.string().trim().max(250, "O autor pode ter até 250 caracteres.") });

export async function editSong(form: FormData) {
  const date = dateSchema.safeParse(form.get("date"));
  if (!date.success) return { error: "Selecione um culto válido." };
  try {
    const id = idSchema.parse(form.get("songId"));
    const song = editedSongSchema.parse(songFields(form));
    await writeWorship(date.data, "songs", () => {
      const { base, version } = importKeys(song);
      return async tx => {
        const current = await tx.worshipSong.findUnique({ where: { id }, select: { id: true } });
        if (!current) throw new FormError("Esta música não está mais disponível.");
        const others = (await findSongVersions(tx, base)).filter(song => song.id !== id);
        if (others.some(other => repeatedLyrics(other.lyrics, song.lyrics))) {
          throw new FormError("Já existe uma música igual na biblioteca.");
        }
        const catalogKey = others.some(other => other.catalogKey === base) ? version : base;
        await tx.worshipSong.update({ where: { id }, data: { ...song, catalogKey } });
      };
    });
    revalidatePath(page);
    return { song: { id, ...song } };
  } catch (error) {
    return { error: messageFor(error) };
  }
}

export async function changeSongOrder(form: FormData) {
  return change(form, "songs", () => {
    const songId = idSchema.parse(form.get("songId"));
    const operation = z.enum(["up", "down", "remove"]).parse(form.get("operation"));
    return async (tx, serviceDate) => {
      const where = { serviceDate_songId: { serviceDate, songId } };
      const current = await tx.worshipSetSong.findUnique({ where });
      if (!current) return;
      if (operation === "remove") {
        await tx.worshipSetSong.delete({ where });
        return;
      }
      const up = operation === "up";
      const other = await tx.worshipSetSong.findFirst({
        where: { serviceDate, position: up ? { lt: current.position } : { gt: current.position } },
        orderBy: { position: up ? "desc" : "asc" },
      });
      if (!other) return;
      await tx.worshipSetSong.update({ where, data: { position: other.position } });
      await tx.worshipSetSong.update({
        where: { serviceDate_songId: { serviceDate, songId: other.songId } }, data: { position: current.position },
      });
    };
  }, "Repertório do culto atualizado.");
}
