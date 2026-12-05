-- CreateEnum
CREATE TYPE "factory_upload_status" AS ENUM ('DRAFT', 'PENDING', 'CLAIMED', 'DONE', 'ERROR');

-- CreateTable
CREATE TABLE "factory_uploads" (
    "id" TEXT NOT NULL,
    "folderName" TEXT NOT NULL,
    "subjectCode" TEXT NOT NULL,
    "chapter" TEXT NOT NULL,
    "sheetTitle" TEXT NOT NULL,
    "note" TEXT,
    "status" "factory_upload_status" NOT NULL DEFAULT 'DRAFT',
    "fileCount" INTEGER NOT NULL DEFAULT 0,
    "totalBytes" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "factory_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_upload_files" (
    "id" TEXT NOT NULL,
    "uploadId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "factory_upload_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "factory_uploads_status_createdAt_idx" ON "factory_uploads"("status", "createdAt");

-- CreateIndex
CREATE INDEX "factory_upload_files_uploadId_idx" ON "factory_upload_files"("uploadId");

-- AddForeignKey
ALTER TABLE "factory_upload_files" ADD CONSTRAINT "factory_upload_files_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "factory_uploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
