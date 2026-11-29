-- CreateEnum
CREATE TYPE "factory_job_status" AS ENUM ('QUEUED', 'RUNNING', 'NEEDS_HUMAN', 'DRAFT_READY', 'PUBLISHED', 'FAILED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "factory_request_kind" AS ENUM ('RETRY', 'DISCARD', 'REJECT_PART');

-- CreateEnum
CREATE TYPE "factory_request_status" AS ENUM ('PENDING', 'DONE');

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "sourceRefs" JSONB;

-- CreateTable
CREATE TABLE "factory_jobs" (
    "id" TEXT NOT NULL,
    "folderKey" TEXT NOT NULL,
    "folderName" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "topicId" TEXT,
    "sheetTitle" TEXT NOT NULL,
    "status" "factory_job_status" NOT NULL DEFAULT 'QUEUED',
    "stage" TEXT,
    "fixRound" INTEGER NOT NULL DEFAULT 0,
    "errors" JSONB,
    "log" JSONB NOT NULL DEFAULT '[]',
    "bigModel" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "factory_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_guides" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "topicId" TEXT,
    "title" TEXT NOT NULL,
    "contentMap" JSONB NOT NULL,
    "guideMd" TEXT NOT NULL,
    "cheatsheetMd" TEXT NOT NULL,
    "answerKey" JSONB NOT NULL,
    "guideStatus" "content_status" NOT NULL DEFAULT 'DRAFT',
    "cheatsheetStatus" "content_status" NOT NULL DEFAULT 'DRAFT',
    "answerKeyStatus" "content_status" NOT NULL DEFAULT 'DRAFT',
    "questionSetId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sheet_guides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_requests" (
    "id" TEXT NOT NULL,
    "kind" "factory_request_kind" NOT NULL,
    "jobId" TEXT NOT NULL,
    "part" TEXT,
    "note" TEXT,
    "useBigModel" BOOLEAN NOT NULL DEFAULT false,
    "status" "factory_request_status" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handledAt" TIMESTAMP(3),

    CONSTRAINT "factory_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factory_heartbeat" (
    "id" TEXT NOT NULL DEFAULT 'mac',
    "lastSeen" TIMESTAMP(3) NOT NULL,
    "quota" JSONB,
    "currentJobId" TEXT,

    CONSTRAINT "factory_heartbeat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "factory_jobs_folderKey_key" ON "factory_jobs"("folderKey");

-- CreateIndex
CREATE INDEX "factory_jobs_status_idx" ON "factory_jobs"("status");

-- CreateIndex
CREATE UNIQUE INDEX "sheet_guides_jobId_key" ON "sheet_guides"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "sheet_guides_questionSetId_key" ON "sheet_guides"("questionSetId");

-- CreateIndex
CREATE INDEX "sheet_guides_subjectId_idx" ON "sheet_guides"("subjectId");

-- CreateIndex
CREATE INDEX "factory_requests_status_idx" ON "factory_requests"("status");

-- AddForeignKey
ALTER TABLE "factory_jobs" ADD CONSTRAINT "factory_jobs_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_jobs" ADD CONSTRAINT "factory_jobs_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_guides" ADD CONSTRAINT "sheet_guides_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "factory_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_guides" ADD CONSTRAINT "sheet_guides_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_guides" ADD CONSTRAINT "sheet_guides_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_guides" ADD CONSTRAINT "sheet_guides_questionSetId_fkey" FOREIGN KEY ("questionSetId") REFERENCES "question_sets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_requests" ADD CONSTRAINT "factory_requests_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "factory_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
