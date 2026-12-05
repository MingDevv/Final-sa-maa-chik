/**
 * โรงงาน: งานฝั่งฐานข้อมูลที่ Mac เรียกผ่าน factory/bridge.ts
 * ทุกฟังก์ชันรับ db เป็นพารามิเตอร์ (เทสได้) — ไม่มี HTTP
 */
import katex from "katex";
import { Prisma, type ErrorReportStatus, type ErrorTarget, type FactoryJobStatus, type PrismaClient } from "@prisma/client";
import { createQuestionSchema } from "@/lib/validation";

type Db = PrismaClient;

export interface DraftQuestion {
  type: "MCQ" | "SHORT_ANSWER" | "WRITTEN";
  prompt: string;
  options?: { key: string; text: string }[];
  answer: unknown;
  explanation?: string;
  rubric?: { description: string; points: number }[];
  points?: number;
  sourceRefs?: { refs: string[]; patternOf?: string };
}

export interface DraftPayload {
  jobId: string;
  title: string;
  contentMap: unknown;
  guideMd: string;
  cheatsheetMd: string;
  answerKey: { answers: { exerciseId: string; answer: string; steps: string[] }[] };
  questions: DraftQuestion[];
}

const MATH = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;

/** หา error ของสูตรทุกตัวในข้อความ (ใช้ตัวแยกสูตรแบบเดียวกับ KatexText) */
export const latexErrors = (field: string, text: string | undefined | null): string[] => {
  if (!text) return [];
  const errs: string[] = [];
  for (const m of text.matchAll(MATH)) {
    const src = m[1] ?? m[2];
    try {
      katex.renderToString(src, { throwOnError: true, displayMode: m[1] !== undefined, strict: "ignore" });
    } catch (e) {
      errs.push(`${field}: สูตร $${src}$ เรนเดอร์ไม่ได้ (${(e as Error).message.split("\n")[0]})`);
    }
  }
  return errs;
};

export const validateDraft = (draft: DraftPayload): string[] => {
  const errs: string[] = [];
  errs.push(...latexErrors("guideMd", draft.guideMd));
  errs.push(...latexErrors("cheatsheetMd", draft.cheatsheetMd));
  draft.answerKey?.answers?.forEach((a) => {
    errs.push(...latexErrors(`answerKey ${a.exerciseId}`, a.answer));
    a.steps?.forEach((s) => errs.push(...latexErrors(`answerKey ${a.exerciseId}`, s)));
  });
  draft.questions.forEach((q, i) => {
    const where = `questions ข้อ ${i + 1}`;
    const parsed = createQuestionSchema.safeParse(q);
    if (!parsed.success) {
      errs.push(`${where}: ${parsed.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}`);
    }
    if (q.type === "MCQ" && q.options?.length !== 4) errs.push(`${where}: ปรนัยต้องมี 4 ตัวเลือก`);
    errs.push(...latexErrors(where, q.prompt));
    errs.push(...latexErrors(where, q.explanation));
    q.options?.forEach((o) => errs.push(...latexErrors(`${where} ตัวเลือก ${o.key}`, o.text)));
  });
  return errs;
};

export const heartbeat = (
  db: Db,
  input: { quota: unknown; currentJobId: string | null; rules?: Record<string, string[]> },
) =>
  db.factoryHeartbeat.upsert({
    where: { id: "mac" },
    create: {
      id: "mac",
      lastSeen: new Date(),
      quota: (input.quota ?? undefined) as Prisma.InputJsonValue | undefined,
      currentJobId: input.currentJobId,
      ...(input.rules !== undefined ? { rules: input.rules as Prisma.InputJsonValue } : {}),
    },
    update: {
      lastSeen: new Date(),
      currentJobId: input.currentJobId,
      ...(input.quota !== null && input.quota !== undefined ? { quota: input.quota as Prisma.InputJsonValue } : {}),
      ...(input.rules !== undefined ? { rules: input.rules as Prisma.InputJsonValue } : {}),
    },
  });

/** Mac: หยิบไฟล์ที่ส่งจากหน้าเว็บ 1 ชุด (เก่าสุด) แล้วคืนเป็น base64 ให้เขียนลงโฟลเดอร์รับเข้า */
export const takeUploads = async (db: Db) => {
  const now = Date.now();
  // เก็บกวาดของค้าง: DRAFT ที่ทิ้งไว้เกิน 1 วัน, DONE ที่เกิน 3 วัน
  await db.factoryUpload.deleteMany({
    where: {
      OR: [
        { status: "DRAFT", createdAt: { lt: new Date(now - 24 * 3600_000) } },
        { status: "DONE", finishedAt: { lt: new Date(now - 3 * 24 * 3600_000) } },
      ],
    },
  });
  const pending = await db.factoryUpload.findFirst({
    where: { status: "PENDING", fileCount: { gt: 0 } },
    orderBy: { createdAt: "asc" },
    include: { files: { orderBy: { id: "asc" } } },
  });
  if (!pending) return null;
  await db.factoryUpload.update({ where: { id: pending.id }, data: { status: "CLAIMED", claimedAt: new Date() } });
  return {
    id: pending.id,
    folderName: pending.folderName,
    subjectCode: pending.subjectCode,
    chapter: pending.chapter,
    sheetTitle: pending.sheetTitle,
    note: pending.note,
    files: pending.files.map((f) => ({
      name: f.name,
      mime: f.mime,
      data: Buffer.from(f.data).toString("base64"),
    })),
  };
};

/** Mac: เขียนไฟล์ลงโฟลเดอร์รับเข้าเสร็จ (ok) หรือไม่สำเร็จ (เก็บไฟล์ไว้ให้กดลองใหม่) */
export const finishUpload = async (db: Db, input: { id: string; ok: boolean; error?: string }) => {
  if (input.ok) {
    await db.factoryUploadFile.deleteMany({ where: { uploadId: input.id } });
    return db.factoryUpload.update({
      where: { id: input.id },
      data: { status: "DONE", finishedAt: new Date(), error: null },
    });
  }
  return db.factoryUpload.update({
    where: { id: input.id },
    data: { status: "ERROR", error: (input.error ?? "เขียนไฟล์ไม่สำเร็จ").slice(0, 500) },
  });
};

export const startJob = async (
  db: Db,
  input: {
    folderKey: string;
    folderName: string;
    subjectCode: string;
    chapter: string;
    sheetTitle: string;
    status?: FactoryJobStatus;
    errors?: string[];
  },
): Promise<{ jobId: string; status: FactoryJobStatus }> => {
  const existing = await db.factoryJob.findUnique({ where: { folderKey: input.folderKey } });
  if (existing) return { jobId: existing.id, status: existing.status };
  const subject = await db.subject.findUnique({ where: { code: input.subjectCode } });
  if (!subject) throw new Error(`ไม่รู้จักวิชา ${input.subjectCode}`);
  let topic = await db.topic.findFirst({
    where: { subjectId: subject.id, title: { path: ["th"], equals: input.chapter } },
    orderBy: { createdAt: "asc" },
  });
  if (!topic) {
    // DRAFT จนกว่าหมิงจะอนุมัติส่วนแรก (factoryService.approvePart เปิดให้)
    topic = await db.topic.create({ data: { subjectId: subject.id, title: { th: input.chapter }, status: "DRAFT" } });
  }
  const job = await db.factoryJob.create({
    data: {
      folderKey: input.folderKey,
      folderName: input.folderName,
      subjectId: subject.id,
      topicId: topic.id,
      sheetTitle: input.sheetTitle,
      status: input.status ?? "QUEUED",
      errors: input.errors ?? undefined,
    },
  });
  return { jobId: job.id, status: job.status };
};

export const updateJob = async (
  db: Db,
  input: {
    jobId: string;
    status?: FactoryJobStatus;
    stage?: string | null;
    fixRound?: number;
    errors?: string[] | null;
    appendLog?: string;
    bigModel?: boolean;
  },
) => {
  const job = await db.factoryJob.findUniqueOrThrow({ where: { id: input.jobId } });
  const log = Array.isArray(job.log) ? (job.log as Prisma.JsonArray) : [];
  return db.factoryJob.update({
    where: { id: input.jobId },
    data: {
      status: input.status,
      stage: input.stage,
      fixRound: input.fixRound,
      bigModel: input.bigModel,
      errors: input.errors === null ? ([] as Prisma.InputJsonValue) : (input.errors ?? undefined),
      log: input.appendLog ? [...log, { at: new Date().toISOString(), msg: input.appendLog }].slice(-200) : undefined,
    },
  });
};

export const pushDraft = async (db: Db, draft: DraftPayload): Promise<{ sheetId: string; questionSetId: string }> => {
  const job = await db.factoryJob.findUniqueOrThrow({ where: { id: draft.jobId }, include: { sheet: true } });
  return db.$transaction(async (tx) => {
    // ล็อกแถวแล้วอ่านสถานะใหม่ในทรานแซกชัน: ถ้าหมิงเพิ่งกดอนุมัติระหว่างที่ Mac กำลังส่งร่าง ส่วนที่อนุมัติแล้วต้องไม่ถูกทับ
    if (job.sheet) await tx.$queryRaw`SELECT id FROM sheet_guides WHERE id = ${job.sheet.id} FOR UPDATE`;
    const sheet = job.sheet ? await tx.sheetGuide.findUnique({ where: { id: job.sheet.id } }) : null;
    let setId = sheet?.questionSetId ?? null;
    if (setId) await tx.$queryRaw`SELECT id FROM question_sets WHERE id = ${setId} FOR UPDATE`;
    const set = setId ? await tx.questionSet.findUnique({ where: { id: setId } }) : null;
    if (!set) {
      const created = await tx.questionSet.create({
        data: {
          title: { th: draft.title },
          subjectId: job.subjectId,
          topicId: job.topicId,
          status: "DRAFT",
          recommendedMinutes: 40,
          metadata: { factoryJobId: job.id },
        },
      });
      setId = created.id;
    }
    // ห้ามลบข้อของชุดที่เผยแพร่แล้ว หรือชุดที่มีคนเคยทำ (คำตอบ/การ์ดทบทวนจะหายตาม cascade)
    const hasAttempts = set ? (await tx.attempt.count({ where: { setId: set.id } })) > 0 : false;
    if (!set || (set.status !== "PUBLISHED" && !hasAttempts)) {
      await tx.question.deleteMany({ where: { setId: setId! } });
      await tx.question.createMany({
        data: draft.questions.map((q, i) => ({
          setId: setId!,
          type: q.type,
          prompt: q.prompt,
          options: (q.options ?? undefined) as Prisma.InputJsonValue | undefined,
          answer: q.answer as Prisma.InputJsonValue,
          explanation: q.explanation,
          rubric: (q.rubric ?? undefined) as Prisma.InputJsonValue | undefined,
          points: q.points ?? 1,
          sortOrder: i,
          sourceRefs: (q.sourceRefs ?? undefined) as Prisma.InputJsonValue | undefined,
        })),
      });
      if (set) await tx.questionSet.update({ where: { id: setId! }, data: { version: { increment: 1 } } });
    }
    const keep = (status: string | undefined) => status === "PUBLISHED";
    const shared = {
      title: draft.title,
      contentMap: draft.contentMap as Prisma.InputJsonValue,
      ...(keep(sheet?.guideStatus) ? {} : { guideMd: draft.guideMd }),
      ...(keep(sheet?.cheatsheetStatus) ? {} : { cheatsheetMd: draft.cheatsheetMd }),
      ...(keep(sheet?.answerKeyStatus) ? {} : { answerKey: draft.answerKey as unknown as Prisma.InputJsonValue }),
    };
    const saved = sheet
      ? await tx.sheetGuide.update({
          where: { id: sheet.id },
          data: { ...shared, version: { increment: 1 }, questionSetId: setId },
        })
      : await tx.sheetGuide.create({
          data: {
            jobId: job.id,
            subjectId: job.subjectId,
            topicId: job.topicId,
            questionSetId: setId,
            title: draft.title,
            contentMap: draft.contentMap as Prisma.InputJsonValue,
            guideMd: draft.guideMd,
            cheatsheetMd: draft.cheatsheetMd,
            answerKey: draft.answerKey as unknown as Prisma.InputJsonValue,
          },
        });
    await tx.factoryJob.update({ where: { id: job.id }, data: { status: "DRAFT_READY", stage: null, errors: [] } });
    return { sheetId: saved.id, questionSetId: setId! };
  });
};

export const takeRequests = (db: Db) =>
  db.factoryRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, include: { job: true } });

export const finishRequest = (db: Db, id: string) =>
  db.factoryRequest.update({ where: { id }, data: { status: "DONE", handledAt: new Date() } });

export const getJob = (db: Db, jobId: string) => db.factoryJob.findUniqueOrThrow({ where: { id: jobId } });

export const listResumable = (db: Db) =>
  db.factoryJob.findMany({ where: { status: { in: ["QUEUED", "RUNNING"] } }, orderBy: { createdAt: "asc" } });

export const checkLatex = (input: { texts: string[] }): string[] =>
  (input.texts ?? []).flatMap((t, i) => latexErrors(`ข้อความ ${i + 1}`, t));

/** รูปแบบเนื้อหาปัจจุบันของเป้าหมายที่ถูกแจ้ง (ใช้ทั้งฝั่ง Mac และหน้าเว็บ) */
export const reportCurrent = (
  report: { target: ErrorTarget; exerciseId: string | null },
  sheet: { guideMd: string; cheatsheetMd: string; answerKey: unknown; contentMap: unknown },
  question: {
    type: string;
    prompt: string;
    options: unknown;
    answer: unknown;
    explanation: string | null;
    rubric: unknown;
    points: number;
    sourceRefs: unknown;
  } | null,
) => {
  if (report.target === "QUESTION") {
    if (!question) return null;
    return {
      type: question.type,
      prompt: question.prompt,
      options: question.options ?? null,
      answer: question.answer,
      explanation: question.explanation ?? "",
      rubric: question.rubric ?? null,
      points: question.points,
      sourceRefs: question.sourceRefs ?? null,
    };
  }
  if (report.target === "GUIDE") return sheet.guideMd;
  if (report.target === "CHEATSHEET") return sheet.cheatsheetMd;
  const answers = ((sheet.answerKey as { answers?: { exerciseId: string; answer: string; steps: string[] }[] } | null)?.answers) ?? [];
  const exercises = ((sheet.contentMap as { exercises?: { id: string; prompt?: string }[] } | null)?.exercises) ?? [];
  const ans = answers.find((a) => a.exerciseId === report.exerciseId);
  const ex = exercises.find((e) => e.id === report.exerciseId);
  return {
    exerciseId: report.exerciseId ?? "",
    prompt: ex?.prompt ?? "",
    answer: ans?.answer ?? "",
    steps: ans?.steps ?? [],
  };
};

/** รายงานที่ค้าง CHECKING เกินเวลานี้ = Mac ตายกลางทาง → กลับเป็น OPEN */
export const STALE_CHECKING_MS = 30 * 60_000;

export const takeReports = async (db: Db, limit = 5) => {
  await db.errorReport.updateMany({
    where: { status: "CHECKING", updatedAt: { lt: new Date(Date.now() - STALE_CHECKING_MS) } },
    data: { status: "OPEN" },
  });
  const rows = await db.errorReport.findMany({
    where: { status: "OPEN" },
    // updatedAt: รายงานที่เพิ่งพัง/เพิ่งถูกแตะจะไปต่อท้ายคิว ไม่ให้ตัวเดียวค้างหัวแถว
    orderBy: { updatedAt: "asc" },
    take: limit,
    include: {
      sheet: { include: { subject: { select: { code: true } } } },
      question: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    target: r.target,
    message: r.message,
    quote: r.quote,
    note: r.note,
    exerciseId: r.exerciseId,
    contentMap: r.sheet.contentMap,
    subjectCode: r.sheet.subject.code,
    current: reportCurrent(r, r.sheet, r.question),
  }));
};

export const updateReport = async (
  db: Db,
  input: { id: string; status: ErrorReportStatus; from?: ErrorReportStatus | ErrorReportStatus[]; proposal?: unknown; checkErrors?: unknown },
): Promise<{ updated: boolean }> => {
  const data: Prisma.ErrorReportUpdateManyMutationInput = { status: input.status };
  if (input.proposal !== undefined) {
    data.proposal = input.proposal === null ? Prisma.JsonNull : (input.proposal as Prisma.InputJsonValue);
  }
  if (input.checkErrors !== undefined) {
    data.checkErrors = input.checkErrors === null ? Prisma.JsonNull : (input.checkErrors as Prisma.InputJsonValue);
  }
  const res = await db.errorReport.updateMany({
    // from = สถานะที่ต้องเป็นอยู่ตอนนี้ ถ้าหมิงปัดตก/ตรวจใหม่ไปแล้วจะไม่ถูกเขียนทับ (updated:false = ข้าม)
    where: { id: input.id, ...(input.from ? { status: Array.isArray(input.from) ? { in: input.from } : input.from } : {}) },
    data,
  });
  return { updated: res.count > 0 };
};
