import { describe, expect, it } from "vitest";
import { fridayService, queueWeekly } from "./weekly";

const date = "2026-11-08";
const team = [
  { personId: "bruno", section: "SOM" as const },
  { personId: "joao", section: "TRANSMISSAO" as const },
  { personId: "carla", section: "DATA_SHOW" as const },
];

describe("lembrete semanal", () => {
  it("resolve o domingo certo apenas a partir das 20h de sexta em São Paulo", () => {
    expect(fridayService(new Date("2026-11-06T22:59:00Z"))).toBeNull();
    expect(fridayService(new Date("2026-11-06T23:00:00Z"))).toBe(date);
    expect(fridayService(new Date("2026-11-07T02:30:00Z"))).toBe(date);
    expect(fridayService(new Date("2026-11-07T03:00:00Z"))).toBeNull();
    expect(fridayService(new Date("2027-01-01T23:00:00Z"))).toBe("2027-01-03");
  });
  it("enfileira cada pessoa uma vez, trava e deduplica a repetição da mesma solicitação de reenvio", async () => {
    let locked = false, cancelled = false;
    const persisted = new Set<string>();
    const store: Parameters<typeof queueWeekly>[0] = {
      get: async () => ({ team, locked, cancelled }),
      recipients: async () => ["bruno", "joao", "diego"].map(id => ({ id, email: id + "@example.test" })),
      insertOnce: async jobs => {
        const initial = persisted.size;
        for (const job of jobs) persisted.add(job.key);
        return persisted.size - initial;
      },
      lock: async () => { locked = true; },
    };
    expect(await queueWeekly(store, date)).toEqual({ queued: 3, valid: true });
    expect(locked).toBe(true);
    expect(await queueWeekly(store, date)).toEqual({ queued: 0, valid: true });
    expect(await queueWeekly(store, date, "manual")).toEqual({ queued: 3, valid: true });
    expect(await queueWeekly(store, date, "manual")).toEqual({ queued: 0, valid: true });
    expect([...persisted].some(key => key.includes("carla"))).toBe(false);
    expect([...persisted]).toContain("WEEKLY_REMINDER/" + date + "/diego");
    cancelled = true;
    expect(await queueWeekly(store, date)).toEqual({ queued: 0, valid: false });
  });
});
