"use server";

import { revalidatePath } from "next/cache";
import { adminSession } from "@/lib/auth";
import { write } from "@/lib/db";
import { FormError, go, messageFor } from "@/lib/form-result";
import { importKeys, parseHolyrics } from "@/lib/holyrics-import";
import { idSchema } from "@/lib/validation";
import { selectedFiles } from "@/lib/worship-files";
import { repeatedLyrics, songCatalogKey, songVersionPrefix } from "@/lib/worship-songs";

const page = "/admin/conteudo-do-culto";
const mb = 1024 * 1024;

export async function savePermissions(form: FormData) {
  try {
    if (!await adminSession()) throw new FormError("Entre como administrador para alterar permissões.");
    const id = idSchema.parse(form.get("personId"));
    const result = await write(tx => tx.person.updateMany({
      where: { id, active: true, pendingApproval: false, email: { not: null } },
      data: {
        canEditWorshipNotices: form.get("notices") === "on",
        canEditWorshipSongs: form.get("songs") === "on",
      },
    }));
    if (!result.count) throw new FormError("Selecione uma conta ativa e aprovada.");
  } catch (error) {
    go(page, "error", messageFor(error));
  }
  go(page, "message", "Permissões salvas.");
}

export type ImportResult = {
  message?: string;
  error?: string;
  issues?: string[];
  remainingIssues?: number;
};

export async function importHolyrics(_previous: ImportResult, form: FormData): Promise<ImportResult> {
  try {
    if (!await adminSession()) throw new FormError("Entre como administrador para importar o repertório.");
    const files = selectedFiles(form, "catalog");
    if (!files.length || files.length > 50 || files.some(file => !file.size) || files.reduce((total, file) => total + file.size, 0) > 4 * mb) {
      throw new FormError("Selecione até 50 arquivos, com até 4 MB no total.");
    }
    const issues: string[] = [];
    const library = new Map<string, ReturnType<typeof parseHolyrics>["songs"][number]>();
    let repeated = 0;
    for (const file of files) {
      try {
        const batch = parseHolyrics(new Uint8Array(await file.arrayBuffer()), file.name);
        issues.push(...batch.issues);
        for (const song of batch.songs) {
          const key = importKeys(song).version;
          if (library.has(key)) repeated++;
          else library.set(key, song);
        }
      } catch (error) {
        issues.push(file.name + " — " + (error instanceof Error ? error.message : "Arquivo não reconhecido."));
      }
    }
    if (library.size > 5000) throw new FormError("Envie no máximo 5.000 músicas válidas por importação.");
    const issueSummary = { issues: issues.slice(0, 40), remainingIssues: Math.max(0, issues.length - 40) };
    if (!library.size) return { error: "Nenhuma música válida para importar.", ...issueSummary };

    const added = await write(async tx => {
      let count = 0;
      const songs = [...library.values()];
      for (let index = 0; index < songs.length; index += 100) {
        const batch = songs.slice(index, index + 100);
        const keys = [...new Set(batch.map(song => songCatalogKey(song.title, song.author)))];
        const existing = await tx.worshipSong.findMany({
          where: { OR: [
            { catalogKey: { in: keys } },
            ...keys.map(key => ({ catalogKey: { startsWith: songVersionPrefix(key) } })),
          ] },
          select: { title: true, author: true, lyrics: true, catalogKey: true },
        });
        const occupied = new Set(existing.map(song => song.catalogKey));
        const versions = new Map<string, string[]>();
        for (const song of existing) {
          const key = songCatalogKey(song.title, song.author);
          const lyrics = versions.get(key) ?? [];
          lyrics.push(song.lyrics);
          versions.set(key, lyrics);
        }
        const data = [];
        for (const song of batch) {
          const { base, version } = importKeys(song);
          const lyrics = versions.get(base) ?? [];
          if (lyrics.some(value => repeatedLyrics(value, song.lyrics))) continue;
          const catalogKey = occupied.has(base) ? version : base;
          occupied.add(catalogKey);
          lyrics.push(song.lyrics);
          versions.set(base, lyrics);
          data.push({ ...song, catalogKey });
        }
        if (data.length) count += (await tx.worshipSong.createMany({ data })).count;
      }
      return count;
    });
    revalidatePath(page);
    return { message: `${added} adicionada(s) · ${library.size - added + repeated} duplicada(s) · ${issues.length} pendência(s)`, ...issueSummary };
  } catch (error) {
    return { error: messageFor(error) };
  }
}
