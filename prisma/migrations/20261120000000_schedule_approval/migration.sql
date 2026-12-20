CREATE TABLE "ScheduleProposal" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cause" TEXT NOT NULL,
    "plan" JSONB NOT NULL,
    "reviewedAt" TIMESTAMP(3),
    "approved" BOOLEAN,
    CONSTRAINT "ScheduleProposal_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ScheduleProposal_reviewedAt_createdAt_idx" ON "ScheduleProposal"("reviewedAt", "createdAt");

UPDATE "NotificationLog"
SET "status" = 'FAILED', "leaseUntil" = NULL, "error" = 'Aviso anterior ao fluxo de aprovação.'
WHERE "type" IN ('SCHEDULE_CHANGE', 'URGENT_CHANGE') AND "status" IN ('PENDING', 'SENDING');
