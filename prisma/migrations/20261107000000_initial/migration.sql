-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Section" AS ENUM ('SOM', 'TRANSMISSAO', 'DATA_SHOW');

-- CreateEnum
CREATE TYPE "Source" AS ENUM ('AUTO', 'MANUAL');

-- CreateEnum
CREATE TYPE "TokenKind" AS ENUM ('EDIT', 'SESSION');

-- CreateEnum
CREATE TYPE "MailStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'PREVIEW', 'FAILED');

-- CreateTable
CREATE TABLE "Person" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "consentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seedKey" TEXT,

    CONSTRAINT "Person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonSection" (
    "personId" TEXT NOT NULL,
    "section" "Section" NOT NULL,

    CONSTRAINT "PersonSection_pkey" PRIMARY KEY ("personId","section")
);

-- CreateTable
CREATE TABLE "Unavailability" (
    "personId" TEXT NOT NULL,
    "date" DATE NOT NULL,

    CONSTRAINT "Unavailability_pkey" PRIMARY KEY ("personId","date")
);

-- CreateTable
CREATE TABLE "Service" (
    "date" DATE NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "locked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("date")
);

-- CreateTable
CREATE TABLE "Assignment" (
    "serviceDate" DATE NOT NULL,
    "section" "Section" NOT NULL,
    "slot" INTEGER NOT NULL,
    "personId" TEXT NOT NULL,
    "source" "Source" NOT NULL DEFAULT 'AUTO',
    "pinned" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("serviceDate","section","slot")
);

-- CreateTable
CREATE TABLE "SectionSetting" (
    "section" "Section" NOT NULL,
    "slots" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "SectionSetting_pkey" PRIMARY KEY ("section")
);

-- CreateTable
CREATE TABLE "ScheduleSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "throughYear" INTEGER NOT NULL,

    CONSTRAINT "ScheduleSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleChange" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cause" TEXT NOT NULL,
    "diff" JSONB NOT NULL,

    CONSTRAINT "ScheduleChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "personId" TEXT,
    "recipient" TEXT NOT NULL,
    "serviceDate" DATE,
    "payload" JSONB NOT NULL,
    "status" "MailStatus" NOT NULL DEFAULT 'PENDING',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "leaseUntil" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Admin" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,

    CONSTRAINT "Admin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminSession" (
    "hash" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "PersonToken" (
    "hash" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "kind" "TokenKind" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonToken_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Person_email_key" ON "Person"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Person_seedKey_key" ON "Person"("seedKey");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_serviceDate_personId_key" ON "Assignment"("serviceDate", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationLog_key_key" ON "NotificationLog"("key");

-- CreateIndex
CREATE INDEX "NotificationLog_status_dueAt_idx" ON "NotificationLog"("status", "dueAt");

-- CreateIndex
CREATE INDEX "NotificationLog_personId_type_status_idx" ON "NotificationLog"("personId", "type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Admin_email_key" ON "Admin"("email");

-- AddForeignKey
ALTER TABLE "PersonSection" ADD CONSTRAINT "PersonSection_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Unavailability" ADD CONSTRAINT "Unavailability_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_serviceDate_fkey" FOREIGN KEY ("serviceDate") REFERENCES "Service"("date") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminSession" ADD CONSTRAINT "AdminSession_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonToken" ADD CONSTRAINT "PersonToken_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

