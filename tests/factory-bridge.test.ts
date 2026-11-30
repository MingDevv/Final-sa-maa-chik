/**
 * โรงงาน: ตัวเชื่อม Mac ↔ ฐานข้อมูล (src/server/factory/bridge-core.ts)
 * validateDraft = เทสธรรมดา; ส่วนที่เหลือต้องมี DB (skip พร้อมเหตุผลถ้าต่อไม่ได้)
 */
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import { db } from "@/lib/db";
import {
  checkLatex,
  finishRequest,
  heartbeat,
  pushDraft,
  startJob,
  takeReports,
  takeRequests,
  updateJob,
  updateReport,
  validateDraft,
  type DraftPayload,
} from "@/server/factory/bridge-core";

const CODE = `TFAC${Date.now().toString(36)}`.slice(0, 20);
let dbReady = false;

const skipBecause = (ctx: TestContext, reason: string) => {
  console.warn(`⏭️ skip: ${reason}`);
  ctx.skip();
};

const mcq = (key = "A") => ({
  type: "MCQ" as const,
  prompt: "ข้อใดถูก $x^2$",
  options: ["A", "B", "C", "D"].map((k) => ({ key: k, text: `ตัวเลือก ${k}` })),
  answer: { kind: "MCQ" as const, correctKeys: [key] },
  explanation: "เพราะ $\\frac{1}{2}$",
  sourceRefs: { refs: ["c1"] },
});

const draft = (jobId: string, over: Partial<DraftPayload> = {}): DraftPayload => ({
  jobId,
  title: "ฟังก์ชัน-ใบงาน1",
  contentMap: { title: "ฟังก์ชัน", items: [{ id: "c1", kind: "definition", text: "x", page: 1, essential: true }], exercises: [] },
  guideMd: "## นิยาม\n\nอธิบาย $f(x)$",
  cheatsheetMd: "## สรุป\n- $f(x)=ax+b$",
  answerKey: { answers: [] },
  questions: [mcq("A"), mcq("B")],
  ...over,
});

beforeAll(async () => {
  dbReady = await db.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  if (dbReady) {
    await db.subject.create({ data: { code: CODE, name: { th: "วิชาทดสอบโรงงาน" }, status: "ARCHIVED" } });
  }
});

afterAll(async () => {
  if (dbReady) await db.subject.deleteMany({ where: { code: CODE } });
  await db.$disconnect();
});

describe("validateDraft", () => {
  it("rejects broken latex", () => {
    const errs = validateDraft(draft("x", { guideMd: "สูตร $\\frac{1}{$ พัง" }));
    expect(errs.some((e) => e.includes("guideMd"))).toBe(true);
  });

  it("rejects MCQ with 3 options", () => {
    const q = { ...mcq(), options: mcq().options.slice(0, 3) };
    const errs = validateDraft(draft("x", { questions: [q] }));
    expect(errs.length).toBeGreaterThan(0);
  });

  it("accepts a good draft", () => {
    expect(validateDraft(draft("x"))).toEqual([]);
  });

  it("checks latex inside answer key steps", () => {
    const errs = validateDraft(
      draft("x", { answerKey: { answers: [{ exerciseId: "e1", answer: "ok", steps: ["$\\sqrt{$"] }] } }),
    );
    expect(errs.some((e) => e.includes("answerKey"))).toBe(true);
  });
});

describe("bridge (ต้องมี DB)", () => {
  const job = (key: string, sheetTitle = "ฟังก์ชัน-ใบงาน1") =>
    startJob(db, { folderKey: key, folderName: `x-${sheetTitle}`, subjectCode: CODE, chapter: "ฟังก์ชัน", sheetTitle });

  it("startJob is idempotent per folderKey", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const a = await job(`${CODE}-k1`);
    const b = await job(`${CODE}-k1`);
    expect(a.jobId).toBe(b.jobId);
    expect(await db.factoryJob.count({ where: { folderKey: `${CODE}-k1` } })).toBe(1);
  });

  it("same folderName with new folderKey creates a second job under the same topic", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const a = await job(`${CODE}-k2a`, "ฟังก์ชัน-ใบงาน2");
    const b = await job(`${CODE}-k2b`, "ฟังก์ชัน-ใบงาน2");
    expect(a.jobId).not.toBe(b.jobId);
    const rows = await db.factoryJob.findMany({ where: { id: { in: [a.jobId, b.jobId] } } });
    expect(rows[0].topicId).toBeTruthy();
    expect(rows[0].topicId).toBe(rows[1].topicId);
  });

  it("startJob reuses topic whose Thai title equals chapter", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const subject = await db.subject.findUniqueOrThrow({ where: { code: CODE } });
    const existing = await db.topic.create({ data: { subjectId: subject.id, title: { th: "เมทริกซ์" } } });
    const { jobId } = await startJob(db, {
      folderKey: `${CODE}-k3`, folderName: "x-เมทริกซ์", subjectCode: CODE, chapter: "เมทริกซ์", sheetTitle: "เมทริกซ์",
    });
    expect((await db.factoryJob.findUniqueOrThrow({ where: { id: jobId } })).topicId).toBe(existing.id);
  });

  it("startJob throws for unknown subject", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    await expect(
      startJob(db, { folderKey: `${CODE}-k4`, folderName: "x", subjectCode: "ไม่มีวิชานี้", chapter: "a", sheetTitle: "a" }),
    ).rejects.toThrow("ไม่รู้จักวิชา");
  });

  it("updateJob appends log and sets fields", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k5`);
    await updateJob(db, { jobId, status: "RUNNING", stage: "read", appendLog: "เริ่มอ่าน" });
    await updateJob(db, { jobId, fixRound: 2, errors: ["x"], appendLog: "รอบ 2" });
    const row = await db.factoryJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(row.status).toBe("RUNNING");
    expect(row.stage).toBe("read");
    expect(row.fixRound).toBe(2);
    expect((row.log as { msg: string }[]).map((l) => l.msg)).toEqual(["เริ่มอ่าน", "รอบ 2"]);
  });

  it("pushDraft twice keeps one SheetGuide and one QuestionSet, version 2", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k6`);
    const first = await pushDraft(db, draft(jobId));
    const second = await pushDraft(db, draft(jobId, { questions: [mcq("C")] }));
    expect(second.sheetId).toBe(first.sheetId);
    expect(second.questionSetId).toBe(first.questionSetId);
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { jobId } });
    expect(sheet.version).toBe(2);
    const set = await db.questionSet.findUniqueOrThrow({ where: { id: first.questionSetId }, include: { questions: true } });
    expect(set.status).toBe("DRAFT");
    expect(set.questions).toHaveLength(1);
    expect(set.questions[0].sourceRefs).toEqual({ refs: ["c1"] });
    expect((set.metadata as { factoryJobId: string }).factoryJobId).toBe(jobId);
    expect((await db.factoryJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe("DRAFT_READY");
  });

  it("pushDraft does not overwrite a PUBLISHED guide or question set", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k7`);
    const first = await pushDraft(db, draft(jobId));
    await db.sheetGuide.update({ where: { jobId }, data: { guideStatus: "PUBLISHED" } });
    await db.questionSet.update({ where: { id: first.questionSetId }, data: { status: "PUBLISHED" } });
    await pushDraft(db, draft(jobId, { guideMd: "## ใหม่", cheatsheetMd: "## ชีทใหม่", questions: [mcq("D")] }));
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { jobId } });
    expect(sheet.guideMd).toBe("## นิยาม\n\nอธิบาย $f(x)$");
    expect(sheet.cheatsheetMd).toBe("## ชีทใหม่");
    const qs = await db.question.findMany({ where: { setId: first.questionSetId } });
    expect(qs).toHaveLength(2);
  });

  it("pushDraft keeps questions of an unpublished set that already has attempts", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k10`);
    const first = await pushDraft(db, draft(jobId));
    await db.attempt.create({ data: { setId: first.questionSetId, guestSessionId: "g-test" } });
    await pushDraft(db, draft(jobId, { questions: [mcq("D")] }));
    const qs = await db.question.findMany({ where: { setId: first.questionSetId } });
    expect(qs).toHaveLength(2);
  });

  it("deleting topic keeps SheetGuide with topicId null", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await startJob(db, {
      folderKey: `${CODE}-k8`, folderName: "x-ลบหัวข้อ", subjectCode: CODE, chapter: "ลบหัวข้อ", sheetTitle: "ลบหัวข้อ",
    });
    await pushDraft(db, draft(jobId));
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { jobId } });
    await db.topic.deleteMany({ where: { id: sheet.topicId! } });
    const after = await db.sheetGuide.findUniqueOrThrow({ where: { jobId } });
    expect(after.topicId).toBeNull();
  });

  it("heartbeat upserts the single mac row", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    await heartbeat(db, { quota: { "5h": 0.5, weekly: 0.9 }, currentJobId: null });
    await heartbeat(db, { quota: null, currentJobId: "j1" });
    const row = await db.factoryHeartbeat.findUniqueOrThrow({ where: { id: "mac" } });
    expect(row.currentJobId).toBe("j1");
  });

  it("takeRequests returns pending oldest first and finishRequest marks done", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k9`);
    const r1 = await db.factoryRequest.create({ data: { kind: "RETRY", jobId } });
    const r2 = await db.factoryRequest.create({ data: { kind: "DISCARD", jobId } });
    const pending = (await takeRequests(db)).filter((r) => r.jobId === jobId);
    expect(pending.map((r) => r.id)).toEqual([r1.id, r2.id]);
    await finishRequest(db, r1.id);
    const again = (await takeRequests(db)).filter((r) => r.jobId === jobId);
    expect(again.map((r) => r.id)).toEqual([r2.id]);
  });

  it("takeReports returns current question in web shape and content map", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k-rep1`);
    const { sheetId, questionSetId } = await pushDraft(db, draft(jobId));
    const q = await db.question.findFirstOrThrow({ where: { setId: questionSetId }, orderBy: { sortOrder: "asc" } });
    const rep = await db.errorReport.create({
      data: { target: "QUESTION", sheetId, questionId: q.id, message: "เฉลยผิด", createdAt: new Date(0) },
    });
    await db.errorReport.update({ where: { id: rep.id }, data: { updatedAt: new Date(0) } }); // head of the updatedAt-ordered queue
    const list = await takeReports(db);
    const found = list.find((r) => r.id === rep.id);
    expect(found).toBeDefined();
    expect(found?.subjectCode).toBe(CODE);
    expect((found?.contentMap as { title: string }).title).toBe("ฟังก์ชัน");
    expect((found?.current as { type: string; answer: unknown }).type).toBe("MCQ");
    expect((found?.current as { answer: unknown }).answer).toEqual({ kind: "MCQ", correctKeys: ["A"] });
    await db.errorReport.deleteMany({ where: { sheetId } }); // leave no OPEN reports behind (takeReports takes only 5)
  });

  it("updateReport on deleted report returns updated false", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    expect(await updateReport(db, { id: "nonexistent-report-id", status: "CHECKING" })).toEqual({ updated: false });
  });

  it("updateReport does not overwrite a report the admin already closed", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k-rep2`);
    const { sheetId } = await pushDraft(db, draft(jobId));
    const rep = await db.errorReport.create({ data: { target: "GUIDE", sheetId, message: "m" } });
    expect(await updateReport(db, { id: rep.id, from: "OPEN", status: "CHECKING" })).toEqual({ updated: true });
    await db.errorReport.update({ where: { id: rep.id }, data: { status: "REJECTED" } });
    expect(await updateReport(db, { id: rep.id, from: "CHECKING", status: "PROPOSED", proposal: { verdict: "not_wrong" } }))
      .toEqual({ updated: false });
    const after = await db.errorReport.findUniqueOrThrow({ where: { id: rep.id } });
    expect(after.status).toBe("REJECTED");
    expect(after.proposal).toBeNull();
    // OPEN -> CHECKING is also refused when not OPEN any more
    expect(await updateReport(db, { id: rep.id, from: "OPEN", status: "CHECKING" })).toEqual({ updated: false });
  });

  it("takeReports resets stale CHECKING to OPEN and orders by updatedAt", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k-rep3`);
    const { sheetId } = await pushDraft(db, draft(jobId));
    const stale = await db.errorReport.create({ data: { target: "GUIDE", sheetId, message: "stale", status: "CHECKING" } });
    const fresh = await db.errorReport.create({ data: { target: "CHEATSHEET", sheetId, message: "fresh", status: "CHECKING" } });
    await db.errorReport.update({ where: { id: stale.id }, data: { updatedAt: new Date(Date.now() - 31 * 60_000) } });
    const list = await takeReports(db, 10_000);
    expect(list.map((r) => r.id)).toContain(stale.id);
    expect(list.map((r) => r.id)).not.toContain(fresh.id);
    expect((await db.errorReport.findUniqueOrThrow({ where: { id: stale.id } })).status).toBe("OPEN");
    expect((await db.errorReport.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe("CHECKING");
    await db.errorReport.deleteMany({ where: { sheetId } });
  });

  it("takeReports puts the least recently touched report first", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await job(`${CODE}-k-rep4`);
    const { sheetId } = await pushDraft(db, draft(jobId));
    const a = await db.errorReport.create({ data: { target: "GUIDE", sheetId, message: "a", createdAt: new Date(1000) } });
    const b = await db.errorReport.create({ data: { target: "CHEATSHEET", sheetId, message: "b", createdAt: new Date(2000) } });
    await db.errorReport.update({ where: { id: a.id }, data: { updatedAt: new Date(Date.now() + 5000) } });
    await db.errorReport.update({ where: { id: b.id }, data: { updatedAt: new Date(Date.now() + 1000) } });
    const ids = (await takeReports(db, 10_000)).map((r) => r.id).filter((i) => i === a.id || i === b.id);
    expect(ids).toEqual([b.id, a.id]);
    await db.errorReport.deleteMany({ where: { sheetId } });
  });

  it("checkLatex flags broken formula", () => {
    const errs = checkLatex({ texts: ["ปกติ $x^2$", "สูตร $\\frac{1}{$ พัง"] });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("เรนเดอร์ไม่ได้");
  });

  it("heartbeat stores rules", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    await heartbeat(db, { quota: { "5h": 0.8 }, currentJobId: null, rules: { questions: ["Rule A"] } });
    await heartbeat(db, { quota: { "5h": 0.7 }, currentJobId: null });
    const row = await db.factoryHeartbeat.findUniqueOrThrow({ where: { id: "mac" } });
    expect(row.rules).toEqual({ questions: ["Rule A"] });
  });
});
