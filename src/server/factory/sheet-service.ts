/**
 * โรงงาน: หน้าของแต่ละแผ่น (/sheets/[id]) — คนทั่วไปเห็นเฉพาะส่วนที่ PUBLISHED, แอดมินเห็นร่างด้วย (ไม่เห็น ARCHIVED)
 */
import type { ContentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { reportService } from "@/server/factory/report-service";
import type { FactoryPart } from "@/server/factory/factory-service";

export interface AnswerKey {
  answers: { exerciseId: string; answer: string; steps: string[]; prompt?: string }[];
}

const exerciseNo = (id: string) => Number(id.replace(/\D/g, "")) || 0;

/** เรียงเฉลยตามลำดับแบบฝึกในชีท (e2 ก่อน e10) และแนบโจทย์จาก content map ให้เช็กถูกข้อ */
export const orderedAnswerKey = (raw: unknown, contentMap: unknown): AnswerKey => {
  const answers = ((raw as AnswerKey | null)?.answers ?? []).slice();
  const exercises = ((contentMap as { exercises?: { id: string; prompt?: string }[] } | null)?.exercises ?? []);
  const prompts = new Map(exercises.map((e) => [e.id, e.prompt]));
  answers.sort((a, b) => exerciseNo(a.exerciseId) - exerciseNo(b.exerciseId));
  return { answers: answers.map((a) => ({ ...a, prompt: prompts.get(a.exerciseId) })) };
};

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
    const rawFlagged = await reportService.flaggedFor({ sheetId: id });
    const flagged = {
      parts: (["GUIDE", "CHEATSHEET", "ANSWER_KEY"] as const).filter((p) => rawFlagged.parts.includes(p)) as string[],
      exerciseIds: rawFlagged.exerciseIds,
    };
    return {
      id: sheet.id,
      title: sheet.title,
      flagged,
      subject: sheet.subject,
      topicTitle: sheet.topic?.title ?? null,
      guideMd: visible(statuses.guide, isAdmin) ? sheet.guideMd : null,
      cheatsheetMd: visible(statuses.cheatsheet, isAdmin) ? sheet.cheatsheetMd : null,
      answerKey: visible(statuses.answerKey, isAdmin) ? orderedAnswerKey(sheet.answerKey, sheet.contentMap) : null,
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
        parts: (
          [
            ["guide", s.guideStatus],
            ["cheatsheet", s.cheatsheetStatus],
            ["questions", s.questionSet?.status ?? null],
            ["answerKey", s.answerKeyStatus],
          ] as [FactoryPart, ContentStatus | null][]
        )
          .filter(([, st]) => visible(st, isAdmin))
          .map(([p]) => p),
        hasDraft: isAdmin && [s.guideStatus, s.cheatsheetStatus, s.answerKeyStatus, s.questionSet?.status].some(isDraft),
      }));
  },
};
