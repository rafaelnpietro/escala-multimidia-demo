import { firstRetainedService } from "@/lib/worship-retention";
import { db } from "@/lib/db";
import { idSchema } from "@/lib/validation";
import { worshipAccess } from "@/lib/worship-access";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!await worshipAccess()) return new Response("Acesso restrito.", { status: 401, headers });
  const id = idSchema.safeParse((await params).id);
  const file = id.success ? await db.worshipAttachment.findUnique({ where: { id: id.data, notice: { serviceDate: { gte: firstRetainedService() } } } }) : null;
  if (!file) return new Response("Arquivo não encontrado.", { status: 404, headers });
  const encoded = encodeURIComponent(file.filename).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16));
  return new Response(file.data, { headers: {
    ...headers,
    "Content-Type": "application/octet-stream",
    "Content-Length": String(file.size),
    "Content-Disposition": "attachment; filename*=UTF-8''" + encoded,
  } });
}
