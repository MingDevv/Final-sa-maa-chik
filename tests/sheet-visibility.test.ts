/**
 * โรงงาน: คนทั่วไปเห็นเฉพาะส่วนที่อนุมัติแล้ว, แอดมินเห็นร่างด้วย
 */
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import { db } from "@/lib/db";
import { pushDraft, startJob } from "@/server/factory/bridge-core";
import { reportService } from "@/server/factory/report-service";
import { sheetService } from "@/server/factory/sheet-service";

const CODE = `TSV${Date.now().toString(36)}`.slice(0, 20);
let dbReady = false;
let subjectId = "";
let n = 0;

const skipBecause = (ctx: TestContext, reason: string) => {
  console.warn(`⏭️ skip: ${reason}`);
  ctx.skip();
};

const makeSheet = async () => {
  n += 1;
  const { jobId } = await startJob(db, {
    folderKey: `${CODE}-${n}`, folderName: `x-${n}`, subjectCode: CODE, chapter: "บท", sheetTitle: `แผ่น ${n}`,
  });
  const { sheetId, questionSetId } = await pushDraft(db, {
    jobId, title: `แผ่น ${n}`, contentMap: {}, guideMd: "## สรุป", cheatsheetMd: "## ชีท",
    answerKey: { answers: [{ exerciseId: "e1", answer: "5", steps: ["x"] }] },
    questions: [{ type: "SHORT_ANSWER", prompt: "p", answer: { kind: "SHORT_ANSWER", accepts: ["1"] }, explanation: "e" }],
  });
  return { sheetId, questionSetId };
};

beforeAll(async () => {
  dbReady = await db.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  if (dbReady) {
    subjectId = (await db.subject.create({ data: { code: CODE, name: { th: "ทดสอบการมองเห็น" }, status: "ARCHIVED" } })).id;
  }
});

afterAll(async () => {
  if (dbReady) await db.subject.deleteMany({ where: { code: CODE } });
  await db.$disconnect();
});

describe("sheetService (ต้องมี DB)", () => {
  it("non-admin gets null when every part is draft", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeSheet();
    expect(await sheetService.getForViewer(sheetId, false)).toBeNull();
  });

  it("non-admin sees only published parts", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeSheet();
    await db.sheetGuide.update({ where: { id: sheetId }, data: { guideStatus: "PUBLISHED" } });
    const v = await sheetService.getForViewer(sheetId, false);
    expect(v?.guideMd).toBe("## สรุป");
    expect(v?.cheatsheetMd).toBeNull();
    expect(v?.answerKey).toBeNull();
    expect(v?.questionSetId).toBeNull();
    expect(v?.draftParts).toEqual([]);
  });

  it("non-admin sees the quiz link only when the set is published", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId, questionSetId } = await makeSheet();
    await db.questionSet.update({ where: { id: questionSetId }, data: { status: "PUBLISHED" } });
    const v = await sheetService.getForViewer(sheetId, false);
    expect(v?.questionSetId).toBe(questionSetId);
    expect(v?.guideMd).toBeNull();
  });

  it("admin sees drafts with draftParts listed", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeSheet();
    await db.sheetGuide.update({ where: { id: sheetId }, data: { guideStatus: "PUBLISHED" } });
    const v = await sheetService.getForViewer(sheetId, true);
    expect(v?.cheatsheetMd).toBe("## ชีท");
    expect(v?.answerKey?.answers).toHaveLength(1);
    expect(v?.draftParts.sort()).toEqual(["answerKey", "cheatsheet", "questions"]);
  });

  it("archived parts are hidden even from admin", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeSheet();
    await db.sheetGuide.update({ where: { id: sheetId }, data: { guideStatus: "ARCHIVED", cheatsheetStatus: "PUBLISHED" } });
    const v = await sheetService.getForViewer(sheetId, true);
    expect(v?.guideMd).toBeNull();
  });

  it("listForSubject hides all-draft sheets from non-admin", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const draftOnly = await makeSheet();
    const partly = await makeSheet();
    await db.sheetGuide.update({ where: { id: partly.sheetId }, data: { answerKeyStatus: "PUBLISHED" } });
    const pub = (await sheetService.listForSubject(subjectId, false)).map((s) => s.id);
    expect(pub).toContain(partly.sheetId);
    expect(pub).not.toContain(draftOnly.sheetId);
    const adm = (await sheetService.listForSubject(subjectId, true)).map((s) => s.id);
    expect(adm).toContain(draftOnly.sheetId);
  });

  it("listForSubject lists only the parts the viewer can open", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeSheet();
    await db.sheetGuide.update({ where: { id: sheetId }, data: { guideStatus: "PUBLISHED", answerKeyStatus: "ARCHIVED" } });
    const pub = (await sheetService.listForSubject(subjectId, false)).find((s) => s.id === sheetId)!;
    expect(pub.parts).toEqual(["guide"]);
    const adm = (await sheetService.listForSubject(subjectId, true)).find((s) => s.id === sheetId)!;
    expect(adm.parts).toEqual(["guide", "cheatsheet", "questions"]);
  });

  it("answer key is in sheet order (e2 before e10) and carries the exercise prompt", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeSheet();
    await db.sheetGuide.update({
      where: { id: sheetId },
      data: {
        answerKeyStatus: "PUBLISHED",
        contentMap: { exercises: [{ id: "e2", prompt: "โจทย์สอง" }, { id: "e10", prompt: "โจทย์สิบ" }] },
        answerKey: { answers: [
          { exerciseId: "e10", answer: "10", steps: [] },
          { exerciseId: "e2", answer: "2", steps: [] },
        ] },
      },
    });
    const v = await sheetService.getForViewer(sheetId, false);
    expect(v?.answerKey?.answers.map((a) => a.exerciseId)).toEqual(["e2", "e10"]);
    expect(v?.answerKey?.answers[0].prompt).toBe("โจทย์สอง");
  });

  it("getForViewer returns flagged parts and exercises", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { sheetId } = await makeSheet();
    await db.sheetGuide.update({ where: { id: sheetId }, data: { guideStatus: "PUBLISHED", answerKeyStatus: "PUBLISHED" } });
    expect((await sheetService.getForViewer(sheetId, false))?.flagged).toEqual({ parts: [], exerciseIds: [] });
    await reportService.create({ target: "GUIDE", sheetId, message: "สรุปผิด" });
    await reportService.create({ target: "ANSWER_KEY", sheetId, exerciseId: "e1", message: "เฉลยผิด" });
    expect((await sheetService.getForViewer(sheetId, false))?.flagged).toEqual({ parts: ["GUIDE", "ANSWER_KEY"], exerciseIds: ["e1"] });
  });

  it("unknown id gives null", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    expect(await sheetService.getForViewer("nope", true)).toBeNull();
  });
});
