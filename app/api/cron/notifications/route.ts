import { constantEqual } from "@/lib/auth";
import { flushNotifications } from "@/lib/notifications";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  const secret = process.env.NOTIFICATIONS_CRON_SECRET;
  if (!secret || !constantEqual(request.headers.get("authorization") ?? "", "Bearer " + secret)) {
    return new Response("Acesso negado", { status: 401 });
  }
  return Response.json(await flushNotifications());
}
