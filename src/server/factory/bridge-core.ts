/**
 * โรงงาน: งานฝั่งฐานข้อมูลที่ Mac เรียกผ่าน factory/bridge.ts
 * ทุกฟังก์ชันรับ db เป็นพารามิเตอร์ (เทสได้) — ไม่มี HTTP
 */
import katex from "katex";
import type { Prisma, PrismaClient, FactoryJobStatus } from "@prisma/client";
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

export const heartbeat = (db: Db, input: { quota: unknown; currentJobId: string | null }) =>
  db.factoryHeartbeat.upsert({
    where: { id: "mac" },
    create: {
      id: "mac",
      lastSeen: new Date(),
      quota: (input.quota ?? undefined) as Prisma.InputJsonValue | undefined,
      currentJobId: input.currentJobId,
    },
    update: {
      lastSeen: new Date(),
      currentJobId: input.currentJobId,
      ...(input.quota !== null && input.quota !== undefined ? { quota: input.quota as Prisma.InputJsonValue } : {}),
    },
  });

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
