import { constantEqual } from "@/lib/auth";
import { demoMode, runDemoReset } from "@/lib/demo";

export const dynamic = "force-dynamic";

/** Restaura o cenário fictício todos os dias (só no modo demonstração). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!demoMode || !secret || !constantEqual(request.headers.get("authorization") ?? "", "Bearer " + secret)) {
    return new Response("Acesso negado", { status: 401 });
  }
  await runDemoReset();
  return Response.json({ ok: true });
}
