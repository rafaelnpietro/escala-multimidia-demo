import { PrismaClient, type Prisma } from "@prisma/client";

const globalDb = globalThis as typeof globalThis & { db?: PrismaClient };
export const db = globalDb.db ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalDb.db = db;

export type Tx = Prisma.TransactionClient;

// Serializa a leitura do estado, a mutação e o recálculo entre instâncias do app.
export function write<T>(action: (tx: Tx) => Promise<T>) {
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(61317, 1)`;
    return action(tx);
  }, { timeout: 20_000, maxWait: 5_000 });
}
