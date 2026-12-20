import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Tx } from "./db";
import { reviewSchedule, stageSchedule, type ProposalPlan } from "./recalculate";
import { saveAvailability } from "./save-availability";

const mocks = vi.hoisted(() => ({
  write: vi.fn(),
  compute: vi.fn(),
  enqueueChange: vi.fn(),
  availabilityConflicts: vi.fn(),
}));
vi.mock("./db", () => ({ write: mocks.write, db: {} }));
vi.mock("./availability-conflicts", () => ({ availabilityConflicts: mocks.availabilityConflicts }));
vi.mock("./notifications", () => ({
  enqueueChange: mocks.enqueueChange,
  flushNotifications: vi.fn(),
}));
vi.mock("./schedule-db", async importOriginal => ({
  ...await importOriginal<typeof import("./schedule-db")>(),
  compute: mocks.compute,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

const now = new Date("2026-11-20T18:00:00Z");
const date = new Date("2026-11-22");
const assignment = (personId: string) => ({
  serviceDate: date, section: "SOM", slot: 1, personId, pinned: false, source: "AUTO",
});

function setup() {
  let published = "original";
  let available = true;
  let proposal: { id: string; cause: string; plan: ProposalPlan; reviewedAt: Date | null } | null = null;
  const createNotices = vi.fn();
  const tx = {
    $executeRaw: vi.fn((sql: TemplateStringsArray) => {
      if (sql[0].startsWith("ROLLBACK")) published = "original";
    }),
    service: {
      findMany: vi.fn(() => [{ date, note: "", cancelled: false, locked: false, lockedSlots: [],
        assignments: [assignment(published)] }]),
    },
    sectionSetting: { findMany: vi.fn(() => []) },
    scheduleSetting: { findUnique: vi.fn(() => null) },
    scheduleProposal: {
      findMany: vi.fn(() => proposal ? [{ plan: proposal.plan }] : []),
      findUnique: vi.fn(() => proposal),
      create: vi.fn(({ data }: { data: { plan: ProposalPlan; cause: string } }) => {
        proposal = { ...data, id: "proposal", reviewedAt: null };
        return proposal;
      }),
      update: vi.fn(({ data }: { data: { reviewedAt: Date } }) => { proposal!.reviewedAt = data.reviewedAt; }),
    },
    admin: { findMany: vi.fn(() => [{ id: "admin", email: "admin@example.test" }]) },
    notificationLog: { createMany: createNotices },
    person: { findMany: vi.fn(() => ["original", "replacement"].map(id => ({
      id, name: id, active: id === "original" || available, email: id + "@example.test",
      sections: [{ section: "SOM" }], unavailable: [],
    }))) },
    assignment: {
      deleteMany: vi.fn(),
      createMany: vi.fn(({ data }: { data: { personId: string }[] }) => { published = data[0].personId; }),
      findMany: vi.fn(() => [
        { ...assignment("original"), serviceDate: new Date("2026-11-08"), section: "DATA_SHOW" }, assignment(published),
      ]),
    },
    scheduleChange: { create: vi.fn() },
  };
  const transaction = tx as unknown as Tx;
  mocks.compute.mockImplementation(() => { published = "replacement"; });
  mocks.write.mockImplementation((action: (client: Tx) => unknown) => action(transaction));
  return {
    createNotices,
    readMonthlyAssignments: tx.assignment.findMany,
    stage: () => stageSchedule(transaction, "Mudança de disponibilidade", now, async () => {}),
    published: () => published,
    markUnavailable: () => { available = false; },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(now);
});

afterEach(() => vi.useRealTimers());

it("mantém a escala e avisa só o admin até a publicação aprovada", async () => {
  const app = setup();
  expect(await app.stage()).toBe(true);
  expect(app.published()).toBe("original");
  expect(app.createNotices).toHaveBeenCalledWith({ data: [expect.objectContaining({
    recipient: "admin@example.test", type: "SCHEDULE_APPROVAL",
  })] });
  expect(mocks.enqueueChange).not.toHaveBeenCalled();

  await reviewSchedule("proposal", true);
  expect(app.published()).toBe("replacement");
  expect(mocks.enqueueChange.mock.calls.map(call => call[1].id)).toEqual(["original", "replacement"]);
  expect(mocks.enqueueChange.mock.calls.map(call => call[2].events[0].schedule)).toEqual([
    [{ date: "2026-11-22", before: ["SOM"], after: [] }],
    [{ date: "2026-11-22", before: [], after: ["SOM"] }],
  ]);
  expect(app.readMonthlyAssignments).toHaveBeenCalledWith(expect.objectContaining({ where: {
    personId: { in: ["original", "replacement"] }, service: { cancelled: false },
    OR: [{ serviceDate: { gte: new Date("2026-11-01"), lt: new Date("2026-12-01") } }],
  } }));
  expect(mocks.enqueueChange.mock.calls.map(call => call[2].events[0].monthlySchedule)).toEqual([
    [{ month: "2026-11", assignments: [{ date: "2026-11-08", section: "DATA_SHOW" }] }],
    [{ month: "2026-11", assignments: [{ date: "2026-11-22", section: "SOM" }] }],
  ]);
  await expect(reviewSchedule("proposal", true)).rejects.toThrow("já foi analisada");
  expect(mocks.enqueueChange).toHaveBeenCalledTimes(2);
});

it("mantém a escala e não avisa voluntários ao rejeitar", async () => {
  const app = setup();
  await app.stage();
  await reviewSchedule("proposal", false);
  expect(app.published()).toBe("original");
  expect(mocks.enqueueChange).not.toHaveBeenCalled();
});

it("envia os cultos em conflito ao gerador ao salvar a disponibilidade", async () => {
  const app = setup();
  const conflict = { personId: "original", date: "2026-11-22", section: "SOM", slot: 1 };
  mocks.availabilityConflicts.mockResolvedValueOnce([]).mockResolvedValueOnce([conflict]);
  await expect(saveAvailability(async () => {})).resolves.toBe(1);
  expect(mocks.compute).toHaveBeenCalledWith(expect.anything(), "2026-11-20", [conflict]);
  expect(app.published()).toBe("original");
  expect(app.createNotices).toHaveBeenCalled();
  expect(mocks.enqueueChange).not.toHaveBeenCalled();
});

it("bloqueia a publicação quando o substituto se torna indisponível", async () => {
  const app = setup();
  await app.stage();
  app.markUnavailable();
  await expect(reviewSchedule("proposal", true)).rejects.toThrow("disponibilidade mudou");
  expect(app.published()).toBe("original");
  expect(mocks.enqueueChange).not.toHaveBeenCalled();
});
