/**
 * โรงงาน: หน้าของแต่ละแผ่น (/sheets/[id]) — คนทั่วไปเห็นเฉพาะส่วนที่ PUBLISHED, แอดมินเห็นร่างด้วย (ไม่เห็น ARCHIVED)
 */
import type { ContentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import type { FactoryPart } from "@/server/factory/factory-service";

export interface AnswerKey {
  answers: { exerciseId: string; answer: string; steps: string[] }[];
}

const visible = (status: ContentStatus | null | undefined, isAdmin: boolean) =>
  status === "PUBLISHED" || (isAdmin && status === "DRAFT");

const isDraft = (status: ContentStatus | null | undefined) => status === "DRAFT";

export const sheetService = {
  async getForViewer(id: string, isAdmin: boolean) {
    const sheet = await db.sheetGuide.findUnique({
      where: { id },
      include: {
        subject: { select: { code: true, name: true, color: true } },
        topic: { select: { title: true } },
        questionSet: { select: { id: true, status: true } },
      },
    });
    if (!sheet) return null;
    const statuses: Record<FactoryPart, ContentStatus | null> = {
      guide: sheet.guideStatus,
      cheatsheet: sheet.cheatsheetStatus,
      answerKey: sheet.answerKeyStatus,
      questions: sheet.questionSet?.status ?? null,
    };
    const parts = Object.values(statuses);
    if (!parts.some((s) => visible(s, isAdmin))) return null;
    return {
      id: sheet.id,
      title: sheet.title,
      subject: sheet.subject,
      topicTitle: sheet.topic?.title ?? null,
      guideMd: visible(statuses.guide, isAdmin) ? sheet.guideMd : null,
      cheatsheetMd: visible(statuses.cheatsheet, isAdmin) ? sheet.cheatsheetMd : null,
      answerKey: visible(statuses.answerKey, isAdmin) ? (sheet.answerKey as unknown as AnswerKey) : null,
      questionSetId: visible(statuses.questions, isAdmin) ? (sheet.questionSet?.id ?? null) : null,
      questionSetPublished: statuses.questions === "PUBLISHED",
      draftParts: isAdmin ? (Object.keys(statuses) as FactoryPart[]).filter((p) => isDraft(statuses[p])) : [],
      updatedAt: sheet.updatedAt,
    };
  },

  async listForSubject(subjectId: string, isAdmin: boolean) {
    const sheets = await db.sheetGuide.findMany({
      where: { subjectId },
      orderBy: { createdAt: "desc" },
      include: { questionSet: { select: { status: true } }, topic: { select: { title: true } } },
    });
    return sheets
      .filter((s) =>
        [s.guideStatus, s.cheatsheetStatus, s.answerKeyStatus, s.questionSet?.status ?? null].some((st) => visible(st, isAdmin)),
      )
      .map((s) => ({
        id: s.id,
        title: s.title,
        topicTitle: s.topic?.title ?? null,
        hasDraft: isAdmin && [s.guideStatus, s.cheatsheetStatus, s.answerKeyStatus, s.questionSet?.status].some(isDraft),
      }));
  },
};
