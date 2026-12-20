import { db } from "@/lib/db";
import { idSchema } from "@/lib/validation";
import { worshipAccess } from "@/lib/worship-access";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  const access = await worshipAccess();
  if (!access) return new Response(null, { status: 401, headers });
  if (!access.songs) return new Response(null, { status: 403, headers });
  const id = idSchema.safeParse((await params).id);
  const song = id.success ? await db.worshipSong.findUnique({
    where: { id: id.data }, select: { lyrics: true },
  }) : null;
  return song ? Response.json(song, { headers }) : new Response(null, { status: 404, headers });
}
