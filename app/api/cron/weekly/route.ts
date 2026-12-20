import { constantEqual } from "@/lib/auth";
import { flushNotifications } from "@/lib/notifications";
import { fridayService } from "@/lib/weekly";
import { scheduleWeekly } from "@/lib/weekly-db";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !constantEqual(request.headers.get("authorization") ?? "", "Bearer " + secret)) {
    return new Response("Acesso negado", { status: 401 });
  }
  const now = new Date(), date = fridayService(now);
  if (!date || process.env.WEEKLY_REMINDERS_ENABLED !== "true") return Response.json({ queued: 0 });
  const queued = await scheduleWeekly(date, now);
  return Response.json({ ...queued, ...(await flushNotifications({ urgent: true, now: new Date() })) });
}
