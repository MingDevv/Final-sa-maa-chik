/**
 * โรงงาน: บริการฝั่งเว็บสำหรับหน้า /factory (แอดมินเท่านั้น — route เป็นคนเช็กสิทธิ์)
 */
import type { ContentStatus, FactoryJobStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { RULE_ROLES, ReportInputError, ruleTextError } from "@/server/factory/report-service";
import { orderedAnswerKey } from "@/server/factory/sheet-service";

export type FactoryPart = "guide" | "cheatsheet" | "answerKey" | "questions";
export const FACTORY_PARTS: FactoryPart[] = ["guide", "cheatsheet", "answerKey", "questions"];

const ONLINE_MS = 10 * 60_000;
const SHEET_FIELD = { guide: "guideStatus", cheatsheet: "cheatsheetStatus", answerKey: "answerKeyStatus" } as const;

/** คำขอที่ทำไม่ได้ในสถานะปัจจุบัน (route ตอบ 409) */
export class FactoryStateError extends Error {}

const loadJob = async (jobId: string) => {
  const job = await db.factoryJob.findUnique({ where: { id: jobId }, include: { sheet: { include: { questionSet: true } } } });
  if (!job) throw new Error("NOT_FOUND");
  return job;
};

type LoadedJob = Awaited<ReturnType<typeof loadJob>>;

const partStatuses = (job: LoadedJob): Record<FactoryPart, ContentStatus | null> => ({
  guide: job.sheet?.guideStatus ?? null,
  cheatsheet: job.sheet?.cheatsheetStatus ?? null,
  answerKey: job.sheet?.answerKeyStatus ?? null,
  questions: job.sheet?.questionSet?.status ?? null,
});

export const factoryService = {
  async getHeartbeat() {
    const hb = await db.factoryHeartbeat.findUnique({ where: { id: "mac" } });
    return {
      online: !!hb && Date.now() - hb.lastSeen.getTime() <= ONLINE_MS,
      lastSeen: hb?.lastSeen ?? null,
      quota: (hb?.quota ?? null) as
        | { "5h"?: number; weekly?: number; quotaOk?: boolean; inboxProblems?: { folder: string; error: string }[] }
        | null,
      currentJobId: hb?.currentJobId ?? null,
      rules: ((hb?.rules ?? {}) as Record<string, string[]>),
    };
  },

  async listPendingRuleRequests() {
    return db.factoryRequest.findMany({
      where: { status: "PENDING", kind: { in: ["ADD_RULE", "REMOVE_RULE"] } },
      orderBy: { createdAt: "asc" },
      select: { id: true, kind: true, part: true, note: true, createdAt: true },
    });
  },

  /** สรุปงานค้างของโรงงาน — ใช้กับการ์ด "งานค้าง" บนหน้าแรก (แอดมินเท่านั้น) */
  async pendingSummary() {
    const [jobs, reports, heartbeat] = await Promise.all([
      db.factoryJob.groupBy({ by: ["status"], _count: { _all: true } }),
      db.errorReport.groupBy({ by: ["status"], _count: { _all: true } }),
      this.getHeartbeat(),
    ]);
    const jobCount = (status: FactoryJobStatus) =>
      jobs.find((j) => j.status === status)?._count._all ?? 0;
    const openReports = reports
      .filter((r) => r.status === "OPEN" || r.status === "CHECKING" || r.status === "PROPOSED")
      .reduce((sum, r) => sum + r._count._all, 0);
    return {
      running: jobCount("QUEUED") + jobCount("RUNNING"),
      drafts: jobCount("DRAFT_READY"),
      needsHuman: jobCount("NEEDS_HUMAN") + jobCount("FAILED"),
      reports: openReports,
      online: heartbeat.online,
      lastSeen: heartbeat.lastSeen,
      total: jobCount("QUEUED") + jobCount("RUNNING") + jobCount("DRAFT_READY") + jobCount("NEEDS_HUMAN") + jobCount("FAILED"),
    };
  },

  async requestRule(kind: "ADD_RULE" | "REMOVE_RULE", role: string, text: string) {
    if (!(RULE_ROLES as readonly string[]).includes(role)) {
      throw new ReportInputError("บทบาทไม่ถูกต้อง");
    }
    const err = ruleTextError(text);
    if (err) throw new ReportInputError(err);
    return db.factoryRequest.create({
      data: { kind, jobId: null, part: role, note: text.trim() },
    });
  },

  async listJobs() {
    const jobs = await db.factoryJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        subject: { select: { code: true, name: true } },
        sheet: { include: { questionSet: { include: { _count: { select: { questions: true } } } } } },
        _count: { select: { requests: { where: { status: "PENDING" } } } },
      },
    });
    return jobs.map((j) => ({
      id: j.id,
      folderName: j.folderName,
      sheetTitle: j.sheetTitle,
      subjectCode: j.subject.code,
      subjectName: j.subject.name,
      status: j.status,
      stage: j.stage,
      fixRound: j.fixRound,
      errors: (j.errors as string[] | null) ?? [],
      bigModel: j.bigModel,
      updatedAt: j.updatedAt,
      createdAt: j.createdAt,
      sheetId: j.sheet?.id ?? null,
      questionCount: j.sheet?.questionSet?._count.questions ?? 0,
      pendingRequests: j._count.requests,
      parts: {
        guide: j.sheet?.guideStatus ?? null,
        cheatsheet: j.sheet?.cheatsheetStatus ?? null,
        answerKey: j.sheet?.answerKeyStatus ?? null,
        questions: j.sheet?.questionSet?.status ?? null,
      } as Record<FactoryPart, ContentStatus | null>,
    }));
  },

  async getJobPreview(jobId: string) {
    const job = await db.factoryJob.findUnique({
      where: { id: jobId },
      include: {
        subject: { select: { code: true, name: true } },
        sheet: { include: { questionSet: { include: { questions: { orderBy: { sortOrder: "asc" } } } } } },
      },
    });
    if (!job) return null;
    return {
      id: job.id,
      sheetTitle: job.sheetTitle,
      subjectCode: job.subject.code,
      subjectName: job.subject.name,
      status: job.status,
      errors: (job.errors as string[] | null) ?? [],
      log: (job.log as { at: string; msg: string }[]) ?? [],
      sheetId: job.sheet?.id ?? null,
      guideMd: job.sheet?.guideMd ?? "",
      cheatsheetMd: job.sheet?.cheatsheetMd ?? "",
      answerKey: orderedAnswerKey(job.sheet?.answerKey ?? null, job.sheet?.contentMap ?? null),
      contentMap: job.sheet?.contentMap ?? null,
      parts: partStatuses(job as unknown as LoadedJob),
      questions: (job.sheet?.questionSet?.questions ?? []).map((q) => ({
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        options: q.options as { key: string; text: string }[] | null,
        answer: q.answer,
        explanation: q.explanation,
        rubric: q.rubric,
        sourceRefs: q.sourceRefs as { refs: string[]; patternOf?: string } | null,
      })),
    };
  },

  async approvePart(jobId: string, part: FactoryPart) {
    const job = await loadJob(jobId);
    if (job.status === "DISCARDED") throw new FactoryStateError("งานนี้ถูกทิ้งไปแล้ว");
    if (!job.sheet) throw new FactoryStateError("ยังไม่มีร่างให้อนุมัติ");
    if (part === "questions") {
      if (!job.sheet.questionSetId) throw new FactoryStateError("ยังไม่มีชุดข้อสอบ");
      await db.questionSet.update({ where: { id: job.sheet.questionSetId }, data: { status: "PUBLISHED" } });
    } else {
      await db.sheetGuide.update({ where: { id: job.sheet.id }, data: { [SHEET_FIELD[part]]: "PUBLISHED" } });
    }
    // หัวข้อบทที่โรงงานสร้างใหม่ซ่อนไว้จนกว่าจะมีส่วนแรกที่อนุมัติ (ไม่ให้คนเห็นหัวข้อว่างในตัวกรอง)
    if (job.topicId) await db.topic.updateMany({ where: { id: job.topicId, status: "DRAFT" }, data: { status: "PUBLISHED" } });
    const after = partStatuses(await loadJob(jobId));
    if (FACTORY_PARTS.every((p) => after[p] === "PUBLISHED")) {
      await db.factoryJob.update({ where: { id: jobId }, data: { status: "PUBLISHED" } });
    }
  },

  async rejectPart(jobId: string, part: FactoryPart, note?: string) {
    const job = await loadJob(jobId);
    if (job.status === "DISCARDED") throw new FactoryStateError("งานนี้ถูกทิ้งไปแล้ว");
    if (partStatuses(job)[part] === "PUBLISHED") throw new FactoryStateError("ส่วนนี้อนุมัติไปแล้ว");
    await db.$transaction([
      db.factoryRequest.create({ data: { kind: "REJECT_PART", jobId, part, note: note?.trim() || null } }),
      db.factoryJob.update({ where: { id: jobId }, data: { status: "QUEUED" } }),
    ]);
  },

  async retry(jobId: string, opts: { useBigModel: boolean; note?: string }) {
    const job = await loadJob(jobId);
    const allowed: FactoryJobStatus[] = ["NEEDS_HUMAN", "FAILED"];
    if (!allowed.includes(job.status)) throw new FactoryStateError("ลองใหม่ได้เฉพาะงานที่รอตัดสินหรือล้มเหลว");
    await db.$transaction([
      db.factoryRequest.create({ data: { kind: "RETRY", jobId, useBigModel: opts.useBigModel, note: opts.note?.trim() || null } }),
      db.factoryJob.update({ where: { id: jobId }, data: { status: "QUEUED" } }),
    ]);
  },

  async discard(jobId: string) {
    const job = await loadJob(jobId);
    const ops = [];
    if (job.sheet) {
      const data: Record<string, ContentStatus> = {};
      for (const p of ["guide", "cheatsheet", "answerKey"] as const) {
        if (job.sheet[SHEET_FIELD[p]] !== "PUBLISHED") data[SHEET_FIELD[p]] = "ARCHIVED";
      }
      ops.push(db.sheetGuide.update({ where: { id: job.sheet.id }, data }));
      if (job.sheet.questionSet && job.sheet.questionSet.status !== "PUBLISHED") {
        ops.push(db.questionSet.update({ where: { id: job.sheet.questionSet.id }, data: { status: "ARCHIVED" } }));
      }
    }
    ops.push(db.factoryRequest.create({ data: { kind: "DISCARD", jobId } }));
    ops.push(db.factoryJob.update({ where: { id: jobId }, data: { status: "DISCARDED" } }));
    await db.$transaction(ops);
  },
};
