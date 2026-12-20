-- AlterTable
ALTER TABLE "Person" ADD COLUMN     "canEditWorshipNotices" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "canEditWorshipSongs" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "WorshipNotice" (
    "id" TEXT NOT NULL,
    "serviceDate" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorshipNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorshipAttachment" (
    "id" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "WorshipAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorshipSong" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "lyrics" TEXT NOT NULL,
    "catalogKey" TEXT NOT NULL,

    CONSTRAINT "WorshipSong_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorshipSetSong" (
    "serviceDate" DATE NOT NULL,
    "songId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "WorshipSetSong_pkey" PRIMARY KEY ("serviceDate","songId")
);

-- CreateIndex
CREATE INDEX "WorshipNotice_serviceDate_createdAt_idx" ON "WorshipNotice"("serviceDate", "createdAt");

-- CreateIndex
CREATE INDEX "WorshipAttachment_noticeId_idx" ON "WorshipAttachment"("noticeId");

-- CreateIndex
CREATE UNIQUE INDEX "WorshipSong_catalogKey_key" ON "WorshipSong"("catalogKey");

-- CreateIndex
CREATE INDEX "WorshipSetSong_serviceDate_position_idx" ON "WorshipSetSong"("serviceDate", "position");

-- AddForeignKey
ALTER TABLE "WorshipNotice" ADD CONSTRAINT "WorshipNotice_serviceDate_fkey" FOREIGN KEY ("serviceDate") REFERENCES "Service"("date") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorshipAttachment" ADD CONSTRAINT "WorshipAttachment_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "WorshipNotice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorshipSetSong" ADD CONSTRAINT "WorshipSetSong_serviceDate_fkey" FOREIGN KEY ("serviceDate") REFERENCES "Service"("date") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorshipSetSong" ADD CONSTRAINT "WorshipSetSong_songId_fkey" FOREIGN KEY ("songId") REFERENCES "WorshipSong"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
