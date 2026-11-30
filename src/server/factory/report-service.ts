/**
 * รายงานข้อผิดของที่โรงงานผลิต: สร้าง/ดู/อนุมัติแก้จริง/ปัดตก/ตรวจใหม่
 */
import { Prisma, type ErrorTarget } from "@prisma/client";
import { db } from "@/lib/db";
import { reportCurrent } from "@/server/factory/bridge-core";
import { createQuestionSchema } from "@/lib/validation";

export class ReportInputError extends Error {}
export class ReportBusyError extends Error {}

export const RULE_ROLES = ["read", "guide", "cheatsheet", "questions", "answer_key", "review"] as const;
export type RuleRole = (typeof RULE_ROLES)[number];

/** ตรวจข้อความกฎตาม Global Constraints (ใช้ร่วมกันระหว่าง reportService.apply และ factoryService.requestRule) */
export function ruleTextError(text: string): string | null {
  if (/[\r\n]/.test(text)) return "กฎต้องมีแค่ 1 บรรทัด (ห้ามขึ้นบรรทัดใหม่)";
  const trimmed = text.trim();
  if (trimmed.length < 10 || trimmed.length > 200) return "กฎต้องยาว 10–200 ตัวอักษร";
  if (trimmed.startsWith("#")) return "กฎห้ามขึ้นต้นด้วย #";
  if (/[\u0e00-\u0e7f]/.test(trimmed) || !/[A-Za-z]/.test(trimmed)) return "กฎต้องเขียนเป็นภาษาอังกฤษ";
  return null;
}

export interface ReportProposal {
  verdict: "wrong" | "not_wrong";
  reasonTh: string;
  fix:
    | {
        kind: "question";
        question: {
          type: "MCQ" | "SHORT_ANSWER" | "WRITTEN";
          prompt: string;
          options?: { key: string; text: string }[] | null;
          answer: unknown;
          explanation?: string;
          rubric?: { description: string; points: number }[] | null;
          points?: number;
          sourceRefs?: unknown;
        };
      }
    | { kind: "edits"; edits: { find: string; replace: string }[] }
    | { kind: "answer"; answer: { exerciseId: string; answer: string; steps: string[] } }
    | null;
  rule: { role: string; text: string } | null;
}

const applyEdits = (text: string, edits: { find: string; replace: string }[]): string => {
  let cur = text;
  for (const ed of edits) {
    if (!ed.find) throw new ReportBusyError("เนื้อหาเปลี่ยนไปแล้ว กดตรวจใหม่");
    const first = cur.indexOf(ed.find);
    if (first === -1 || cur.indexOf(ed.find, first + ed.find.length) !== -1) {
      throw new ReportBusyError("เนื้อหาเปลี่ยนไปแล้ว กดตรวจใหม่");
    }
    cur = cur.slice(0, first) + ed.replace + cur.slice(first + ed.find.length);
  }
  return cur;
};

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

    // ล็อกต่อเป้าหมาย (pg_advisory_xact_lock) กัน POST ซ้อนกันผ่านการเช็คซ้ำพร้อมกัน — ไม่ต้องมี migration
    const lockKey = [sheetId, input.target, questionId ?? "", exerciseId ?? ""].join("|");
    const created = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      const where: Prisma.ErrorReportWhereInput = {
        sheetId: sheetId!,
        target: input.target,
        status: { in: [...UNFINISHED] },
        questionId,
        exerciseId,
      };
      if (await tx.errorReport.findFirst({ where, select: { id: true } })) {
        throw new ReportBusyError("มีรายงานของส่วนนี้ที่กำลังตรวจอยู่แล้ว");
      }
      return tx.errorReport.create({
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

  async list() {
    const rows = await db.errorReport.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        sheet: { include: { subject: { select: { code: true, name: true } } } },
        question: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      target: r.target,
      sheetId: r.sheetId,
      questionId: r.questionId,
      exerciseId: r.exerciseId,
      quote: r.quote,
      message: r.message,
      note: r.note,
      status: r.status,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      resolvedAt: r.resolvedAt,
      sheetTitle: r.sheet.title,
      subjectCode: r.sheet.subject.code,
      subjectName: r.sheet.subject.name,
      jobId: r.sheet.jobId,
      current: reportCurrent(r, r.sheet, r.question),
      proposal: (r.proposal as ReportProposal | null) ?? null,
      checkErrors: Array.isArray(r.checkErrors) ? (r.checkErrors as string[]) : [],
    }));
  },

  async apply(id: string, opts: { addRule: boolean; ruleText?: string }): Promise<void> {
    await db.$transaction(async (tx) => {
      // ล็อกรายงานก่อน แล้วอ่านสถานะใหม่: กดอนุมัติซ้ำสองครั้งพร้อมกันต้องผ่านแค่ครั้งเดียว
      await tx.$queryRaw`SELECT id FROM error_reports WHERE id = ${id} FOR UPDATE`;
      const meta = await tx.errorReport.findUnique({ where: { id }, select: { sheetId: true, questionId: true } });
      if (!meta) throw new Error("NOT_FOUND");
      // ล็อกเนื้อหาที่จะแก้ (ลำดับเดียวกับ pushDraft: sheet_guides → question_sets) ก่อนอ่านเนื้อหาปัจจุบัน
      await tx.$queryRaw`SELECT id FROM sheet_guides WHERE id = ${meta.sheetId} FOR UPDATE`;
      if (meta.questionId) {
        await tx.$queryRaw`SELECT id FROM question_sets WHERE id = (SELECT "setId" FROM questions WHERE id = ${meta.questionId}) FOR UPDATE`;
      }
      const report = await tx.errorReport.findUnique({ where: { id }, include: { sheet: true, question: true } });
      if (!report) throw new Error("NOT_FOUND");
      if (report.status !== "PROPOSED") {
        throw new ReportBusyError("อนุมัติได้เฉพาะรายงานที่รอหมิงอนุมัติ");
      }
      const checkErrors = Array.isArray(report.checkErrors) ? (report.checkErrors as string[]) : [];
      if (checkErrors.length > 0) {
        throw new ReportBusyError("ข้อเสนอนี้ยังไม่ผ่านการตรวจ กรุณากดตรวจใหม่");
      }
      const proposal = report.proposal as ReportProposal | null;
      if (!proposal || proposal.verdict !== "wrong" || !proposal.fix) {
        throw new ReportBusyError("อนุมัติได้เฉพาะข้อเสนอที่ตรวจว่าผิดจริง");
      }

      if (opts.addRule) {
        const role = proposal.rule?.role ?? "";
        if (!(RULE_ROLES as readonly string[]).includes(role)) {
          throw new ReportInputError("บทบาทของกฎไม่ถูกต้อง");
        }
        const text = opts.ruleText ?? proposal.rule?.text ?? "";
        const err = ruleTextError(text);
        if (err) throw new ReportInputError(err);
      }

      if (report.target === "QUESTION") {
        if (proposal.fix.kind !== "question" || !report.questionId || !report.question) {
          throw new ReportBusyError("ข้อมูลข้อสอบที่แก้ไม่ตรงเป้าหมาย");
        }
        const q = proposal.fix.question;
        if (q.type !== report.question.type) {
          throw new ReportBusyError("ห้ามเปลี่ยนชนิดข้อสอบ");
        }
        const candidate = {
          type: q.type,
          prompt: q.prompt,
          options: q.options ?? undefined,
          answer: q.answer,
          explanation: q.explanation ?? "",
          rubric: q.rubric ?? undefined,
          points: q.points ?? report.question.points,
        };
        const parsed = createQuestionSchema.safeParse(candidate);
        if (!parsed.success || (q.type === "MCQ" && q.options?.length !== 4)) {
          throw new ReportBusyError("ข้อเสนอแก้ข้อสอบไม่ถูกต้อง (รูปแบบข้อหรือเฉลยผิด) กดตรวจใหม่");
        }
        // sourceRefs แทนทั้งก้อน แต่ patternOf เดิมต้องไม่หาย ถ้าข้อเสนอไม่ได้ใส่มา
        const curRefs = report.question.sourceRefs as { patternOf?: unknown } | null;
        const nextRefs = q.sourceRefs ? ({ ...(q.sourceRefs as Record<string, unknown>) } as Record<string, unknown>) : null;
        if (nextRefs && nextRefs.patternOf === undefined && curRefs?.patternOf !== undefined) nextRefs.patternOf = curRefs.patternOf;
        await tx.question.update({
          where: { id: report.questionId },
          data: {
            prompt: q.prompt,
            options: q.options ? (q.options as Prisma.InputJsonValue) : Prisma.DbNull,
            answer: q.answer as Prisma.InputJsonValue,
            explanation: q.explanation ?? "",
            rubric: q.rubric ? (q.rubric as Prisma.InputJsonValue) : Prisma.DbNull,
            points: q.points ?? report.question.points,
            sourceRefs: nextRefs ? (nextRefs as Prisma.InputJsonValue) : Prisma.DbNull,
          },
        });
        await tx.questionSet.update({
          where: { id: report.question.setId },
          data: { version: { increment: 1 } },
        });
      } else if (report.target === "GUIDE" || report.target === "CHEATSHEET") {
        if (proposal.fix.kind !== "edits" || !proposal.fix.edits.length) {
          throw new ReportBusyError("ข้อมูลการแก้ไม่ตรงเป้าหมาย");
        }
        const field = report.target === "GUIDE" ? "guideMd" : "cheatsheetMd";
        const nextMd = applyEdits(report.sheet[field], proposal.fix.edits);
        await tx.sheetGuide.update({
          where: { id: report.sheetId },
          data: { [field]: nextMd, version: { increment: 1 } },
        });
      } else {
        if (proposal.fix.kind !== "answer" || !report.exerciseId) {
          throw new ReportBusyError("ข้อมูลเฉลยที่แก้ไม่ตรงเป้าหมาย");
        }
        const cur = ((report.sheet.answerKey as { answers?: { exerciseId: string; answer: string; steps: string[] }[] } | null)?.answers) ?? [];
        const idx = cur.findIndex((a) => a.exerciseId === report.exerciseId);
        if (idx === -1) throw new ReportBusyError("เนื้อหาเปลี่ยนไปแล้ว กดตรวจใหม่");
        const nextAnswers = cur.slice();
        nextAnswers[idx] = {
          exerciseId: report.exerciseId,
          answer: proposal.fix.answer.answer,
          steps: proposal.fix.answer.steps ?? [],
        };
        await tx.sheetGuide.update({
          where: { id: report.sheetId },
          data: { answerKey: { answers: nextAnswers } as Prisma.InputJsonValue, version: { increment: 1 } },
        });
      }

      await tx.errorReport.update({
        where: { id },
        data: { status: "FIXED", resolvedAt: new Date() },
      });

      if (opts.addRule && proposal.rule) {
        const text = (opts.ruleText ?? proposal.rule.text).trim();
        await tx.factoryRequest.create({
          data: { kind: "ADD_RULE", jobId: report.sheet.jobId, part: proposal.rule.role, note: text },
        });
      }
    });
  },

  async reject(id: string): Promise<void> {
    const res = await db.errorReport.updateMany({
      where: { id, status: { in: [...UNFINISHED] } },
      data: { status: "REJECTED", resolvedAt: new Date() },
    });
    if (res.count === 0) {
      if (!(await db.errorReport.findUnique({ where: { id }, select: { id: true } }))) throw new Error("NOT_FOUND");
      throw new ReportBusyError("รายงานนี้ปิดไปแล้ว");
    }
  },

  async recheck(id: string, note?: string): Promise<void> {
    const res = await db.errorReport.updateMany({
      where: { id, status: "PROPOSED" },
      data: {
        status: "OPEN",
        note: note?.trim() || null,
        proposal: Prisma.DbNull,
        checkErrors: Prisma.DbNull,
      },
    });
    if (res.count === 0) {
      if (!(await db.errorReport.findUnique({ where: { id }, select: { id: true } }))) throw new Error("NOT_FOUND");
      throw new ReportBusyError("ตรวจใหม่ได้เฉพาะรายงานที่รอหมิงอนุมัติ");
    }
  },
};
