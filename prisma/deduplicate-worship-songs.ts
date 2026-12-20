import { Prisma } from "@prisma/client";
import { db, write } from "../lib/db";
import { repeatedLyrics, songCatalogKey } from "../lib/worship-songs";

const apply = process.argv.includes("--apply");

async function main() {
  const removed = await write(async tx => {
    const songs = await tx.worshipSong.findMany({ orderBy: { id: "asc" } });
    songs.sort((a, b) => b.lyrics.length - a.lyrics.length);
    const catalog = new Map<string, typeof songs>();
    const duplicates = new Map<string, typeof songs>();

    for (const song of songs) {
      const key = songCatalogKey(song.title, song.author);
      const versions = catalog.get(key) ?? [];
      const keeper = versions.find(version => repeatedLyrics(version.lyrics, song.lyrics));
      if (keeper) {
        const copies = duplicates.get(keeper.id) ?? [];
        copies.push(song);
        duplicates.set(keeper.id, copies);
      } else {
        versions.push(song);
        catalog.set(key, versions);
      }
    }

    let count = 0;
    for (const [id, copies] of duplicates) {
      count += copies.length;
      console.log(`${copies[0].title} — ${copies.length} cópia(s)`);
      if (!apply) continue;

      const ids = copies.map(song => song.id);
      await tx.$executeRaw`
        INSERT INTO "WorshipSetSong" ("serviceDate", "songId", "position")
        SELECT "serviceDate", ${id}, min("position")
        FROM "WorshipSetSong"
        WHERE "songId" IN (${Prisma.join(ids)})
        GROUP BY "serviceDate"
        ON CONFLICT ("serviceDate", "songId") DO UPDATE
        SET "position" = least("WorshipSetSong"."position", excluded."position")
      `;
      await tx.worshipSetSong.deleteMany({ where: { songId: { in: ids } } });
      await tx.worshipSong.deleteMany({ where: { id: { in: ids } } });
      const base = songCatalogKey(copies[0].title, copies[0].author);
      if (copies.some(song => song.catalogKey === base)) {
        await tx.worshipSong.update({ where: { id }, data: { catalogKey: base } });
      }
    }
    return count;
  });

  console.log(apply ? `${removed} cópia(s) removida(s).` : `${removed} cópia(s) encontradas em simulação.`);
}

main().catch(error => {
  console.error("Falha ao limpar o repertório.", error.code ?? error.errorCode ?? error.name);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
