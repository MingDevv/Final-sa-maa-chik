/**
 * รายงานข้อผิด: สร้าง/กันซ้ำ/cascade/flaggedFor + การ์ดแอดมินของ API
 */
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import { db } from "@/lib/db";
import { pushDraft, startJob, type DraftPayload } from "@/server/factory/bridge-core";
import { ReportBusyError, ReportInputError, reportService } from "@/server/factory/report-service";
import { POST as reportRoute } from "@/app/api/factory/reports/route";

const CODE = `TFR${Date.now().toString(36)}`.slice(0, 20);
let dbReady = false;
let n = 0;

const skipBecause = (ctx: TestContext, reason: string) => {
  console.warn(`⏭️ skip: ${reason}`);
  ctx.skip();
};

const makeDraft = (jobId: string): DraftPayload => ({
  jobId,
  title: "แผ่นทดสอบ",
  contentMap: { items: [], exercises: [] },
  guideMd: "## a",
  cheatsheetMd: "## b",
  answerKey: { answers: [{ exerciseId: "e1", answer: "1", steps: ["s"] }] },
  questions: [{
    type: "MCQ", prompt: "p", options: ["A", "B", "C", "D"].map((k) => ({ key: k, text: k })),
    answer: { kind: "MCQ", correctKeys: ["A"] }, explanation: "e", sourceRefs: { refs: ["c1"] },
  }],
});

const makeJob = async () => {
  n += 1;
  const { jobId } = await startJob(db, {
    folderKey: `${CODE}-${n}`, folderName: `x-${n}`, subjectCode: CODE, chapter: "บททดสอบ", sheetTitle: `แผ่น ${n}`,
  });
  const pushed = await pushDraft(db, makeDraft(jobId));
  const q = await db.question.findFirstOrThrow({ where: { setId: pushed.questionSetId } });
  return { jobId, ...pushed, questionId: q.id };
};

beforeAll(async () => {
  dbReady = await db.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  if (dbReady) await db.subject.create({ data: { code: CODE, name: { th: "ทดสอบรายงาน" }, status: "ARCHIVED" } });
});

afterAll(async () => {
  if (dbReady) await db.subject.deleteMany({ where: { code: CODE } });
  await db.$disconnect();
});

describe("reportService (ต้องมี DB)", () => {
  it("creates QUESTION report and finds the sheet itself", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId, questionId } = await makeJob();
    const { id } = await reportService.create({ target: "QUESTION", questionId, message: "เฉลยผิด" });
    const r = await db.errorReport.findUniqueOrThrow({ where: { id } });
    expect(r.sheetId).toBe(sheetId);
    expect(r.status).toBe("OPEN");
  });

  it("refuses question from a non-factory set", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const subject = await db.subject.findUniqueOrThrow({ where: { code: CODE } });
    const set = await db.questionSet.create({
      data: { subjectId: subject.id, title: "ตรง", questions: { create: { type: "SHORT_ANSWER", prompt: "p", answer: { kind: "SHORT", accepted: ["x"] }, explanation: "e" } } },
      include: { questions: true },
    });
    await expect(reportService.create({ target: "QUESTION", questionId: set.questions[0].id, message: "m" }))
      .rejects.toBeInstanceOf(ReportInputError);
  });

  it("refuses unknown exerciseId for ANSWER_KEY", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeJob();
    await expect(reportService.create({ target: "ANSWER_KEY", sheetId, exerciseId: "zzz", message: "m" }))
      .rejects.toBeInstanceOf(ReportInputError);
    await expect(reportService.create({ target: "ANSWER_KEY", sheetId, exerciseId: "e1", message: "m" }))
      .resolves.toHaveProperty("id");
  });

  it("second unfinished report on same target is refused", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeJob();
    const first = await reportService.create({ target: "GUIDE", sheetId, message: "m" });
    await expect(reportService.create({ target: "GUIDE", sheetId, message: "m2" })).rejects.toBeInstanceOf(ReportBusyError);
    await db.errorReport.update({ where: { id: first.id }, data: { status: "REJECTED" } });
    await expect(reportService.create({ target: "GUIDE", sheetId, message: "m3" })).resolves.toHaveProperty("id");
  });

  it("report disappears when its question is deleted by a new draft", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId, questionId } = await makeJob();
    const { id } = await reportService.create({ target: "QUESTION", questionId, message: "m" });
    await pushDraft(db, makeDraft(jobId));
    expect(await db.errorReport.count({ where: { id } })).toBe(0);
  });

  it("flaggedFor lists only unfinished reports", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId, questionId } = await makeJob();
    const g = await reportService.create({ target: "GUIDE", sheetId, message: "m" });
    const c = await reportService.create({ target: "CHEATSHEET", sheetId, message: "m" });
    const k = await reportService.create({ target: "ANSWER_KEY", sheetId, exerciseId: "e1", message: "m" });
    const q = await reportService.create({ target: "QUESTION", questionId, message: "m" });
    await db.errorReport.update({ where: { id: g.id }, data: { status: "PROPOSED" } });
    await db.errorReport.update({ where: { id: c.id }, data: { status: "FIXED" } });
    await db.errorReport.update({ where: { id: k.id }, data: { status: "REJECTED" } });
    await db.errorReport.update({ where: { id: q.id }, data: { status: "CHECKING" } });
    const f = await reportService.flaggedFor({ sheetId, questionIds: [questionId] });
    expect(f.parts).toEqual(["GUIDE"]);
    expect(f.exerciseIds).toEqual([]);
    expect(f.questionIds).toEqual([questionId]);
  });
});

describe("report API admin guard", () => {
  it("POST without admin cookie is forbidden", async () => {
    const res = await reportRoute(
      new Request("http://x/api/factory/reports", { method: "POST", body: JSON.stringify({ target: "GUIDE", sheetId: "a", message: "m" }) }),
    );
    expect(res.status).toBe(403);
  });
});
