ALTER TABLE "Person"
ADD COLUMN "pendingApproval" BOOLEAN NOT NULL DEFAULT false,
ADD CONSTRAINT "Person_pendingApproval_inactive" CHECK (NOT ("pendingApproval" AND "active"));
