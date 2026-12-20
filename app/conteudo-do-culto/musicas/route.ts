import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { worshipAccess } from "@/lib/worship-access";
import { normalizeSongText } from "@/lib/worship-songs";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const access = await worshipAccess();
  if (!access) return new Response(null, { status: 401, headers });
  if (!access.songs) return new Response(null, { status: 403, headers });

  const query = new URL(request.url).searchParams.get("q") ?? "";
  if (query.length > 250) return new Response(null, { status: 400, headers });
  const normalized = normalizeSongText(query);
  if (!normalized) return Response.json({ ids: [] }, { headers });

  const terms = [...new Set(normalized.split(" "))];
  const matches = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT "id"
    FROM "WorshipSong"
    CROSS JOIN LATERAL (
      SELECT lower(regexp_replace(normalize(concat_ws(' ', "title", "author", "lyrics"), NFD),
        ${"[\u0300-\u036f]"}, '', 'g')) AS "searchText"
    ) AS catalog
    WHERE ${Prisma.join(terms.map(term => Prisma.sql`strpos(catalog."searchText", ${term}) > 0`), " AND ")}
  `);
  return Response.json({ ids: matches.map(song => song.id) }, { headers });
}
