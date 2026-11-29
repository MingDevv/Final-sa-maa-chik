-- CreateEnum
CREATE TYPE "error_target" AS ENUM ('QUESTION', 'GUIDE', 'CHEATSHEET', 'ANSWER_KEY');

-- CreateEnum
CREATE TYPE "error_report_status" AS ENUM ('OPEN', 'CHECKING', 'PROPOSED', 'FIXED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "factory_request_kind" ADD VALUE 'ADD_RULE';
ALTER TYPE "factory_request_kind" ADD VALUE 'REMOVE_RULE';

-- AlterTable
ALTER TABLE "factory_heartbeat" ADD COLUMN     "rules" JSONB;

-- AlterTable
ALTER TABLE "factory_requests" ALTER COLUMN "jobId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "error_reports" (
    "id" TEXT NOT NULL,
    "target" "error_target" NOT NULL,
    "sheetId" TEXT NOT NULL,
    "questionId" TEXT,
    "exerciseId" TEXT,
    "quote" TEXT,
    "message" TEXT NOT NULL,
    "note" TEXT,
    "status" "error_report_status" NOT NULL DEFAULT 'OPEN',
    "proposal" JSONB,
    "checkErrors" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "error_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "error_reports_status_idx" ON "error_reports"("status");

-- CreateIndex
CREATE INDEX "error_reports_sheetId_idx" ON "error_reports"("sheetId");

-- AddForeignKey
ALTER TABLE "error_reports" ADD CONSTRAINT "error_reports_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "sheet_guides"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_reports" ADD CONSTRAINT "error_reports_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
