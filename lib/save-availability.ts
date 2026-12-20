import { localDate } from "./calendar";
import { write, type Tx } from "./db";
import { refreshSchedule, stageSchedule } from "./recalculate";
import { slotKey } from "./schedule";
import { availabilityConflicts } from "./availability-conflicts";

export async function saveAvailability(mutate: (tx: Tx, today: string) => Promise<void>) {
  const now = new Date(), today = localDate(now);
  const result = await write(async tx => {
    const key = (item: Awaited<ReturnType<typeof availabilityConflicts>>[number]) => slotKey(item) + "/" + item.personId;
    const previous = new Set((await availabilityConflicts(tx, today)).map(key));
    await mutate(tx, today);
    const conflicts = (await availabilityConflicts(tx, today)).filter(item => !previous.has(key(item)));
    const pending = conflicts.length > 0 && await stageSchedule(tx, "Mudança de disponibilidade", now, async () => {}, conflicts);
    return { conflicts: conflicts.length, pending };
  });
  refreshSchedule(result.pending);
  return result.conflicts;
}
