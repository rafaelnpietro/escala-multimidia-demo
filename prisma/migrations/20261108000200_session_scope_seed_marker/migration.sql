ALTER TYPE "TokenKind" ADD VALUE 'VIEW';
CREATE TABLE "SeedMarker" (
    "key" TEXT NOT NULL,
    CONSTRAINT "SeedMarker_pkey" PRIMARY KEY ("key")
);
INSERT INTO "SeedMarker" ("key")
SELECT 'initial-team' WHERE EXISTS (SELECT 1 FROM "Person" WHERE "seedKey" IS NOT NULL);
