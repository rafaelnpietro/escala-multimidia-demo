import { addDays, dbDate, localDate } from "./calendar";
import { write } from "./db";

export function firstRetainedService(now = new Date()) {
  return dbDate(addDays(localDate(now), -1));
}

export function purgeExpiredWorship(now = new Date()) {
  const where = { serviceDate: { lt: firstRetainedService(now) } };
  return write(async tx => {
    const notices = await tx.worshipNotice.deleteMany({ where });
    const repertoire = await tx.worshipSetSong.deleteMany({ where });
    return { notices: notices.count, repertoire: repertoire.count };
  });
}
