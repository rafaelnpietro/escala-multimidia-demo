import { constantEqual } from "@/lib/auth";
import { purgeExpiredWorship } from "@/lib/worship-retention";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !constantEqual(request.headers.get("authorization") ?? "", "Bearer " + secret)) {
    return new Response("Acesso negado", { status: 401 });
  }
  return Response.json(await purgeExpiredWorship());
}
