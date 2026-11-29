/**
 * รายงานข้อผิดของที่โรงงานผลิต: สร้างรายงาน + ถามว่าส่วนไหนมีรายงานค้าง
 */
import type { ErrorTarget, Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export class ReportInputError extends Error {}
export class ReportBusyError extends Error {}

export type ReportInput = {
  target: ErrorTarget;
  sheetId?: string;
  questionId?: string;
  exerciseId?: string;
  quote?: string;
  message: string;
};

const UNFINISHED = ["OPEN", "CHECKING", "PROPOSED"] as const;
const NOT_FACTORY = "แจ้งได้เฉพาะข้อจากโรงงาน";

const answerExerciseIds = (answerKey: unknown): string[] => {
  const answers = (answerKey as { answers?: { exerciseId?: unknown }[] } | null)?.answers;
  return Array.isArray(answers) ? answers.map((a) => String(a?.exerciseId)) : [];
};

export const reportService = {
  async create(input: ReportInput): Promise<{ id: string }> {
    let sheetId = input.sheetId;
    let questionId: string | null = null;
    let exerciseId: string | null = null;

    if (input.target === "QUESTION") {
      if (!input.questionId) throw new ReportInputError("ต้องระบุข้อที่แจ้ง");
      const question = await db.question.findUnique({ where: { id: input.questionId }, include: { set: true } });
      const factoryJobId = (question?.set.metadata as { factoryJobId?: unknown } | null)?.factoryJobId;
      if (!question || !factoryJobId) throw new ReportInputError(NOT_FACTORY);
      const sheet = await db.sheetGuide.findUnique({ where: { questionSetId: question.setId }, select: { id: true } });
      if (!sheet) throw new ReportInputError(NOT_FACTORY);
      sheetId = sheet.id;
      questionId = question.id;
    } else {
      if (!sheetId) throw new ReportInputError("ต้องระบุแผ่นที่แจ้ง");
      const sheet = await db.sheetGuide.findUnique({ where: { id: sheetId }, select: { answerKey: true } });
      if (!sheet) throw new ReportInputError("ไม่พบแผ่นนี้");
      if (input.target === "ANSWER_KEY") {
        if (!input.exerciseId || !answerExerciseIds(sheet.answerKey).includes(input.exerciseId)) {
          throw new ReportInputError("ไม่พบแบบฝึกนี้ในเฉลย");
        }
        exerciseId = input.exerciseId;
      }
    }

    const where: Prisma.ErrorReportWhereInput = {
      sheetId: sheetId!,
      target: input.target,
      status: { in: [...UNFINISHED] },
      questionId,
      exerciseId,
    };
    if (await db.errorReport.findFirst({ where, select: { id: true } })) {
      throw new ReportBusyError("มีรายงานของส่วนนี้ที่กำลังตรวจอยู่แล้ว");
    }

    const created = await db.errorReport.create({
      data: {
        target: input.target,
        sheetId: sheetId!,
        questionId,
        exerciseId,
        quote: input.quote?.trim() || null,
        message: input.message.trim(),
      },
      select: { id: true },
    });
    return { id: created.id };
  },

  async flaggedFor(input: { questionIds?: string[]; sheetId?: string }) {
    const or: Prisma.ErrorReportWhereInput[] = [];
    if (input.questionIds?.length) or.push({ target: "QUESTION", questionId: { in: input.questionIds } });
    if (input.sheetId) or.push({ target: { not: "QUESTION" }, sheetId: input.sheetId });
    if (!or.length) return { questionIds: [], parts: [], exerciseIds: [] };
    const rows = await db.errorReport.findMany({
      where: { status: { in: [...UNFINISHED] }, OR: or },
      select: { target: true, questionId: true, exerciseId: true },
    });
    const parts = new Set<"GUIDE" | "CHEATSHEET" | "ANSWER_KEY">();
    const questionIds = new Set<string>();
    const exerciseIds = new Set<string>();
    for (const r of rows) {
      if (r.target === "QUESTION") {
        if (r.questionId) questionIds.add(r.questionId);
        continue;
      }
      parts.add(r.target);
      if (r.target === "ANSWER_KEY" && r.exerciseId) exerciseIds.add(r.exerciseId);
    }
    return { questionIds: [...questionIds], parts: [...parts], exerciseIds: [...exerciseIds] };
  },
};
