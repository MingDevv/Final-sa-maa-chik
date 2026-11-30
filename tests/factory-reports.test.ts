/**
 * รายงานข้อผิด: สร้าง/กันซ้ำ/cascade/flaggedFor + การ์ดแอดมินของ API
 */
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { pushDraft, startJob, type DraftPayload } from "@/server/factory/bridge-core";
import { ReportBusyError, ReportInputError, reportService } from "@/server/factory/report-service";
import { POST as reportRoute } from "@/app/api/factory/reports/route";
import { POST as applyRoute } from "@/app/api/factory/reports/[id]/apply/route";
import { POST as rejectRoute } from "@/app/api/factory/reports/[id]/reject/route";
import { POST as recheckRoute } from "@/app/api/factory/reports/[id]/recheck/route";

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

  it("apply QUESTION updates the same row and bumps set version", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { questionSetId, questionId } = await makeJob();
    const attempt = await db.attempt.create({
      data: {
        setId: questionSetId,
        guestSessionId: "g-apply-test",
        answers: { create: { questionId, answer: { selectedKeys: ["A"] }, isCorrect: true } },
      },
      include: { answers: true },
    });
    const { id } = await reportService.create({ target: "QUESTION", questionId, message: "เฉลยผิด" });
    await db.errorReport.update({
      where: { id },
      data: {
        status: "PROPOSED",
        checkErrors: [],
        proposal: {
          verdict: "wrong",
          reasonTh: "เฉลยควรเป็น B",
          fix: {
            kind: "question",
            question: {
              type: "MCQ",
              prompt: "โจทย์ใหม่",
              options: ["A", "B", "C", "D"].map((k) => ({ key: k, text: `ตัวเลือก ${k}` })),
              answer: { kind: "MCQ", correctKeys: ["B"] },
              explanation: "คำอธิบายใหม่",
              sourceRefs: { refs: ["c1"] },
            },
          },
          rule: { role: "questions", text: "Double-check every calculation step." },
        },
      },
    });
    await reportService.apply(id, { addRule: false });
    const qAfter = await db.question.findUniqueOrThrow({ where: { id: questionId } });
    expect(qAfter.prompt).toBe("โจทย์ใหม่");
    expect(qAfter.answer).toEqual({ kind: "MCQ", correctKeys: ["B"] });
    const setAfter = await db.questionSet.findUniqueOrThrow({ where: { id: questionSetId } });
    expect(setAfter.version).toBe(2);
    const ansAfter = await db.attemptAnswer.findUnique({ where: { id: attempt.answers[0].id } });
    expect(ansAfter?.questionId).toBe(questionId);
    expect((await db.errorReport.findUniqueOrThrow({ where: { id } })).status).toBe("FIXED");
  });

  it("apply GUIDE edits current markdown and bumps sheet version", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeJob();
    const { id } = await reportService.create({ target: "GUIDE", sheetId, message: "คำผิด" });
    await db.errorReport.update({
      where: { id },
      data: {
        status: "PROPOSED",
        checkErrors: [],
        proposal: {
          verdict: "wrong",
          reasonTh: "แก้หัวข้อ",
          fix: { kind: "edits", edits: [{ find: "## a", replace: "## สรุปใหม่" }] },
          rule: { role: "guide", text: "Check section headings for clarity." },
        },
      },
    });
    await reportService.apply(id, { addRule: false });
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { id: sheetId } });
    expect(sheet.guideMd).toBe("## สรุปใหม่");
    expect(sheet.version).toBe(2);
  });

  it("apply refuses when edit text no longer matches and changes nothing", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeJob();
    const { id } = await reportService.create({ target: "GUIDE", sheetId, message: "คำผิด" });
    await db.errorReport.update({
      where: { id },
      data: {
        status: "PROPOSED",
        checkErrors: [],
        proposal: {
          verdict: "wrong",
          reasonTh: "แก้",
          fix: { kind: "edits", edits: [{ find: "## a", replace: "## b" }] },
          rule: { role: "guide", text: "Check section headings for clarity." },
        },
      },
    });
    await db.sheetGuide.update({ where: { id: sheetId }, data: { guideMd: "## เนื้อหาใหม่ทับแล้ว" } });
    await expect(reportService.apply(id, { addRule: false })).rejects.toThrow("เนื้อหาเปลี่ยนไปแล้ว กดตรวจใหม่");
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { id: sheetId } });
    expect(sheet.guideMd).toBe("## เนื้อหาใหม่ทับแล้ว");
    expect((await db.errorReport.findUniqueOrThrow({ where: { id } })).status).toBe("PROPOSED");
  });

  it("apply ANSWER_KEY replaces only that exercise", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId, sheetId } = await makeJob();
    await db.sheetGuide.update({
      where: { id: sheetId },
      data: {
        answerKey: {
          answers: [
            { exerciseId: "e1", answer: "1", steps: ["s1"] },
            { exerciseId: "e2", answer: "2", steps: ["s2"] },
          ],
        },
      },
    });
    const { id } = await reportService.create({ target: "ANSWER_KEY", sheetId, exerciseId: "e1", message: "ผิด" });
    await db.errorReport.update({
      where: { id },
      data: {
        status: "PROPOSED",
        checkErrors: [],
        proposal: {
          verdict: "wrong",
          reasonTh: "แก้เป็น 10",
          fix: { kind: "answer", answer: { exerciseId: "e1", answer: "10", steps: ["แก้แล้ว"] } },
          rule: { role: "answer_key", text: "Recompute every numeric step carefully." },
        },
      },
    });
    await reportService.apply(id, { addRule: false });
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { jobId } });
    expect((sheet.answerKey as { answers: { exerciseId: string; answer: string }[] }).answers).toEqual([
      { exerciseId: "e1", answer: "10", steps: ["แก้แล้ว"] },
      { exerciseId: "e2", answer: "2", steps: ["s2"] },
    ]);
  });

  it("apply refuses proposal with checkErrors or verdict not_wrong", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeJob();
    const { id: id1 } = await reportService.create({ target: "GUIDE", sheetId, message: "m" });
    await db.errorReport.update({
      where: { id: id1 },
      data: {
        status: "PROPOSED",
        checkErrors: ["มีข้อผิดพลาด"],
        proposal: { verdict: "wrong", reasonTh: "x", fix: { kind: "edits", edits: [{ find: "## a", replace: "## b" }] }, rule: null },
      },
    });
    await expect(reportService.apply(id1, { addRule: false })).rejects.toBeInstanceOf(ReportBusyError);
    await reportService.reject(id1);

    const { id: id2 } = await reportService.create({ target: "GUIDE", sheetId, message: "m2" });
    await db.errorReport.update({
      where: { id: id2 },
      data: { status: "PROPOSED", checkErrors: [], proposal: { verdict: "not_wrong", reasonTh: "ถูกอยู่แล้ว", fix: null, rule: null } },
    });
    await expect(reportService.apply(id2, { addRule: false })).rejects.toBeInstanceOf(ReportBusyError);
  });

  it("apply with addRule queues ADD_RULE with edited text and rejects multi-line rule text", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId, sheetId } = await makeJob();
    const { id } = await reportService.create({ target: "GUIDE", sheetId, message: "m" });
    await db.errorReport.update({
      where: { id },
      data: {
        status: "PROPOSED",
        checkErrors: [],
        proposal: {
          verdict: "wrong",
          reasonTh: "แก้",
          fix: { kind: "edits", edits: [{ find: "## a", replace: "## b" }] },
          rule: { role: "guide", text: "Original proposed rule text." },
        },
      },
    });
    await expect(reportService.apply(id, { addRule: true, ruleText: "Line 1\nLine 2" })).rejects.toBeInstanceOf(ReportInputError);
    await reportService.apply(id, { addRule: true, ruleText: "Edited single-line English rule." });
    const req = await db.factoryRequest.findFirstOrThrow({ where: { jobId, kind: "ADD_RULE" } });
    expect(req.part).toBe("guide");
    expect(req.note).toBe("Edited single-line English rule.");
  });

  it("recheck clears proposal and keeps note; reject closes any unfinished report", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeJob();
    const { id } = await reportService.create({ target: "GUIDE", sheetId, message: "m" });
    await db.errorReport.update({
      where: { id },
      data: {
        status: "PROPOSED",
        checkErrors: ["err"],
        proposal: { verdict: "wrong", reasonTh: "x", fix: null, rule: null },
      },
    });
    await reportService.recheck(id, "ตรวจอีกรอบ");
    const afterRecheck = await db.errorReport.findUniqueOrThrow({ where: { id } });
    expect(afterRecheck.status).toBe("OPEN");
    expect(afterRecheck.note).toBe("ตรวจอีกรอบ");
    expect(afterRecheck.proposal).toBeNull();
    expect(afterRecheck.checkErrors).toBeNull();

    await reportService.reject(id);
    const afterReject = await db.errorReport.findUniqueOrThrow({ where: { id } });
    expect(afterReject.status).toBe("REJECTED");
    expect(afterReject.resolvedAt).not.toBeNull();
  });
});

describe("reportService hardening (ต้องมี DB)", () => {
  const proposeGuide = async (id: string) =>
    db.errorReport.update({
      where: { id },
      data: {
        status: "PROPOSED",
        checkErrors: [],
        proposal: { verdict: "wrong", reasonTh: "x", fix: { kind: "edits", edits: [{ find: "## a", replace: "## b2" }] }, rule: null },
      },
    });

  const proposeQuestion = async (id: string, question: Prisma.InputJsonObject) =>
    db.errorReport.update({
      where: { id },
      data: { status: "PROPOSED", checkErrors: [], proposal: { verdict: "wrong", reasonTh: "x", fix: { kind: "question", question }, rule: null } },
    });

  it("double apply on the same report applies once (version +1, one ADD_RULE)", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId, jobId } = await makeJob();
    const { id } = await reportService.create({ target: "GUIDE", sheetId, message: "m" });
    await db.errorReport.update({
      where: { id },
      data: {
        status: "PROPOSED", checkErrors: [],
        proposal: { verdict: "wrong", reasonTh: "x", fix: { kind: "edits", edits: [{ find: "## a", replace: "## b2" }] }, rule: { role: "guide", text: "Keep headings short and clear." } },
      },
    });
    const results = await Promise.allSettled([
      reportService.apply(id, { addRule: true }),
      reportService.apply(id, { addRule: true }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ReportBusyError);
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { id: sheetId } });
    expect(sheet.version).toBe(2);
    expect(await db.factoryRequest.count({ where: { jobId, kind: "ADD_RULE" } })).toBe(1);
    await expect(reportService.apply(id, { addRule: false })).rejects.toBeInstanceOf(ReportBusyError);
  });

  it("apply waits for pushDraft's lock instead of overwriting a regenerated guide", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId, jobId } = await makeJob();
    const { id } = await reportService.create({ target: "GUIDE", sheetId, message: "m" });
    await proposeGuide(id);
    // pushDraft ที่ส่งทับระหว่างที่ apply กำลังวิ่ง: ผลลัพธ์ต้องเป็นลำดับใดลำดับหนึ่ง ไม่ใช่ lost update
    const [, applied] = await Promise.allSettled([
      pushDraft(db, { ...makeDraft(jobId), guideMd: "## a regenerated" }),
      reportService.apply(id, { addRule: false }),
    ]);
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { id: sheetId } });
    if (applied.status === "fulfilled") {
      // apply ได้ล็อกก่อน: pushDraft ตามมาเขียนทับทีหลัง → version 3; หรือ push มาก่อนแล้ว find ไม่เจอ
      expect([2, 3]).toContain(sheet.version);
    } else {
      expect(applied.reason).toBeInstanceOf(ReportBusyError);
      expect(sheet.guideMd).toBe("## a regenerated");
      expect(sheet.version).toBe(2);
    }
  });

  it("reject and recheck do not touch a report that moved on", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeJob();
    const { id } = await reportService.create({ target: "GUIDE", sheetId, message: "m" });
    await proposeGuide(id);
    await db.errorReport.update({ where: { id }, data: { status: "FIXED" } });
    await expect(reportService.recheck(id)).rejects.toBeInstanceOf(ReportBusyError);
    await expect(reportService.reject(id)).rejects.toBeInstanceOf(ReportBusyError);
    expect((await db.errorReport.findUniqueOrThrow({ where: { id } })).status).toBe("FIXED");
  });

  it("two simultaneous creates for the same target: only one succeeds", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeJob();
    const results = await Promise.allSettled([
      reportService.create({ target: "GUIDE", sheetId, message: "m1" }),
      reportService.create({ target: "GUIDE", sheetId, message: "m2" }),
      reportService.create({ target: "GUIDE", sheetId, message: "m3" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.errorReport.count({ where: { sheetId, target: "GUIDE" } })).toBe(1);
  });

  it("apply QUESTION with an invalid proposal returns 409-class error and writes nothing", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { questionId, questionSetId } = await makeJob();
    const { id } = await reportService.create({ target: "QUESTION", questionId, message: "m" });
    await proposeQuestion(id, {
      type: "MCQ", prompt: "ใหม่",
      options: [{ key: "A", text: "a" }, { key: "B", text: "b" }],
      answer: { kind: "MCQ", correctKeys: ["B"] }, explanation: "e",
    });
    await expect(reportService.apply(id, { addRule: false })).rejects.toBeInstanceOf(ReportBusyError);
    const q = await db.question.findUniqueOrThrow({ where: { id: questionId } });
    expect(q.prompt).toBe("p");
    expect((await db.questionSet.findUniqueOrThrow({ where: { id: questionSetId } })).version).toBe(1);
    expect((await db.errorReport.findUniqueOrThrow({ where: { id } })).status).toBe("PROPOSED");

    await proposeQuestion(id, { type: "MCQ", prompt: "ใหม่", options: ["A", "B", "C", "D"].map((k) => ({ key: k, text: k })), answer: { kind: "SHORT", accepted: ["x"] }, explanation: "e" });
    await expect(reportService.apply(id, { addRule: false })).rejects.toBeInstanceOf(ReportBusyError);
  });

  it("apply QUESTION keeps patternOf when the fix omits it and stores SQL NULL for absent fields", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { questionId } = await makeJob();
    await db.question.update({ where: { id: questionId }, data: { sourceRefs: { refs: ["c1"], patternOf: "e2" } } });
    const { id } = await reportService.create({ target: "QUESTION", questionId, message: "m" });
    await proposeQuestion(id, {
      type: "MCQ", prompt: "ใหม่", options: ["A", "B", "C", "D"].map((k) => ({ key: k, text: k })),
      answer: { kind: "MCQ", correctKeys: ["C"] }, explanation: "e", sourceRefs: { refs: ["c2"] },
    });
    await reportService.apply(id, { addRule: false });
    const q = await db.question.findUniqueOrThrow({ where: { id: questionId } });
    expect(q.sourceRefs).toEqual({ refs: ["c2"], patternOf: "e2" });
    const [row] = await db.$queryRaw<{ rubric_null: boolean }[]>`SELECT (rubric IS NULL) AS rubric_null FROM questions WHERE id = ${questionId}`;
    expect(row.rubric_null).toBe(true);
  });
});

describe("report API admin guard", () => {
  it("POST without admin cookie is forbidden", async () => {
    const res = await reportRoute(
      new Request("http://x/api/factory/reports", { method: "POST", body: JSON.stringify({ target: "GUIDE", sheetId: "a", message: "m" }) }),
    );
    expect(res.status).toBe(403);
    const ctx = { params: Promise.resolve({ id: "r1" }) };
    expect((await applyRoute(new Request("http://x", { method: "POST", body: JSON.stringify({ addRule: false }) }), ctx)).status).toBe(403);
    expect((await rejectRoute(new Request("http://x", { method: "POST", body: "{}" }), ctx)).status).toBe(403);
    expect((await recheckRoute(new Request("http://x", { method: "POST", body: "{}" }), ctx)).status).toBe(403);
  });
});
