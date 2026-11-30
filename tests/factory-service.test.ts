/**
 * โรงงาน: บริการฝั่งเว็บ (อนุมัติ/ไม่ผ่าน/ลองใหม่/ทิ้ง) + การ์ดแอดมินของ API
 */
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import { db } from "@/lib/db";
import { pushDraft, startJob, type DraftPayload } from "@/server/factory/bridge-core";
import { factoryService, FactoryStateError } from "@/server/factory/factory-service";
import { ReportInputError } from "@/server/factory/report-service";
import { POST as approveRoute } from "@/app/api/factory/jobs/[id]/approve/route";
import { POST as rulesRoute } from "@/app/api/factory/rules/route";

const CODE = `TFS${Date.now().toString(36)}`.slice(0, 20);
let dbReady = false;
let n = 0;

const skipBecause = (ctx: TestContext, reason: string) => {
  console.warn(`⏭️ skip: ${reason}`);
  ctx.skip();
};

const makeJob = async (chapter = "บททดสอบ") => {
  n += 1;
  const { jobId } = await startJob(db, {
    folderKey: `${CODE}-${n}`, folderName: `x-${n}`, subjectCode: CODE, chapter, sheetTitle: `แผ่น ${n}`,
  });
  const draft: DraftPayload = {
    jobId,
    title: `แผ่น ${n}`,
    contentMap: { items: [], exercises: [] },
    guideMd: "## a",
    cheatsheetMd: "## b",
    answerKey: { answers: [] },
    questions: [{
      type: "MCQ", prompt: "p", options: ["A", "B", "C", "D"].map((k) => ({ key: k, text: k })),
      answer: { kind: "MCQ", correctKeys: ["A"] }, explanation: "e", sourceRefs: { refs: ["c1"] },
    }],
  };
  const pushed = await pushDraft(db, draft);
  return { jobId, ...pushed };
};

beforeAll(async () => {
  dbReady = await db.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  if (dbReady) await db.subject.create({ data: { code: CODE, name: { th: "ทดสอบบริการโรงงาน" }, status: "ARCHIVED" } });
});

afterAll(async () => {
  if (dbReady) await db.subject.deleteMany({ where: { code: CODE } });
  await db.$disconnect();
});

describe("factoryService (ต้องมี DB)", () => {
  it("approve questions publishes the set", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId, questionSetId } = await makeJob();
    await factoryService.approvePart(jobId, "questions");
    expect((await db.questionSet.findUniqueOrThrow({ where: { id: questionSetId } })).status).toBe("PUBLISHED");
    expect((await db.factoryJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe("DRAFT_READY");
  });

  it("approving all four parts marks job PUBLISHED", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await makeJob();
    for (const part of ["guide", "cheatsheet", "answerKey", "questions"] as const) {
      await factoryService.approvePart(jobId, part);
    }
    expect((await db.factoryJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe("PUBLISHED");
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { jobId } });
    expect([sheet.guideStatus, sheet.cheatsheetStatus, sheet.answerKeyStatus]).toEqual(["PUBLISHED", "PUBLISHED", "PUBLISHED"]);
  });

  it("reject creates REJECT_PART request with note", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await makeJob();
    await factoryService.rejectPart(jobId, "cheatsheet", "ขาดสูตร");
    const reqs = await db.factoryRequest.findMany({ where: { jobId } });
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toMatchObject({ kind: "REJECT_PART", part: "cheatsheet", note: "ขาดสูตร", status: "PENDING" });
    expect((await db.factoryJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe("QUEUED");
  });

  it("reject of an already published part is refused", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await makeJob();
    await factoryService.approvePart(jobId, "guide");
    await expect(factoryService.rejectPart(jobId, "guide")).rejects.toBeInstanceOf(FactoryStateError);
  });

  it("retry only allowed from NEEDS_HUMAN or FAILED", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await makeJob();
    await expect(factoryService.retry(jobId, { useBigModel: true })).rejects.toBeInstanceOf(FactoryStateError);
    await db.factoryJob.update({ where: { id: jobId }, data: { status: "NEEDS_HUMAN" } });
    await factoryService.retry(jobId, { useBigModel: true, note: "ลองใหม่" });
    const r = await db.factoryRequest.findFirstOrThrow({ where: { jobId } });
    expect(r).toMatchObject({ kind: "RETRY", useBigModel: true, note: "ลองใหม่" });
  });

  it("discard archives unpublished parts only", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId, questionSetId } = await makeJob();
    await factoryService.approvePart(jobId, "guide");
    await factoryService.discard(jobId);
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { jobId } });
    expect(sheet.guideStatus).toBe("PUBLISHED");
    expect(sheet.cheatsheetStatus).toBe("ARCHIVED");
    expect((await db.questionSet.findUniqueOrThrow({ where: { id: questionSetId } })).status).toBe("ARCHIVED");
    expect((await db.factoryRequest.findFirstOrThrow({ where: { jobId } })).kind).toBe("DISCARD");
  });

  it("new chapter topic stays hidden until the first part is approved", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await makeJob("บทใหม่ยังไม่อนุมัติ");
    const job = await db.factoryJob.findUniqueOrThrow({ where: { id: jobId }, include: { topic: true } });
    expect(job.topic?.status).toBe("DRAFT");
    await factoryService.approvePart(jobId, "cheatsheet");
    expect((await db.topic.findUniqueOrThrow({ where: { id: job.topicId! } })).status).toBe("PUBLISHED");
  });

  it("discarded job can no longer be approved or rejected", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await makeJob();
    await factoryService.discard(jobId);
    await expect(factoryService.approvePart(jobId, "guide")).rejects.toBeInstanceOf(FactoryStateError);
    await expect(factoryService.rejectPart(jobId, "guide")).rejects.toBeInstanceOf(FactoryStateError);
    const sheet = await db.sheetGuide.findUniqueOrThrow({ where: { jobId } });
    expect(sheet.guideStatus).toBe("ARCHIVED");
  });

  it("heartbeat offline after 10 minutes", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    await db.factoryHeartbeat.upsert({
      where: { id: "mac" }, create: { id: "mac", lastSeen: new Date() }, update: { lastSeen: new Date() },
    });
    expect((await factoryService.getHeartbeat()).online).toBe(true);
    await db.factoryHeartbeat.update({ where: { id: "mac" }, data: { lastSeen: new Date(Date.now() - 11 * 60_000) } });
    expect((await factoryService.getHeartbeat()).online).toBe(false);
  });

  it("listJobs includes sheet info and pending requests", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await makeJob();
    await factoryService.rejectPart(jobId, "guide", "x");
    const row = (await factoryService.listJobs()).find((j) => j.id === jobId)!;
    expect(row.questionCount).toBe(1);
    expect(row.pendingRequests).toBe(1);
    expect(row.parts.guide).toBe("DRAFT");
  });

  it("getJobPreview returns answers and refs", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const { jobId } = await makeJob();
    const p = await factoryService.getJobPreview(jobId);
    expect(p?.questions[0].answer).toEqual({ kind: "MCQ", correctKeys: ["A"] });
    expect(p?.questions[0].sourceRefs).toEqual({ refs: ["c1"] });
  });

  it("requestRule queues request without a job", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    const text = "Always verify every formula against the content map.";
    const req = await factoryService.requestRule("ADD_RULE", "guide", text);
    expect(req.jobId).toBeNull();
    expect(req.kind).toBe("ADD_RULE");
    expect(req.part).toBe("guide");
    expect(req.note).toBe(text);
    const pending = await factoryService.listPendingRuleRequests();
    expect(pending.some((p) => p.id === req.id)).toBe(true);
    await db.factoryRequest.delete({ where: { id: req.id } });
  });

  it("requestRule rejects invalid text", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DB");
    await expect(factoryService.requestRule("ADD_RULE", "guide", "Line1\nLine2")).rejects.toBeInstanceOf(ReportInputError);
    await expect(factoryService.requestRule("ADD_RULE", "guide", "# heading")).rejects.toBeInstanceOf(ReportInputError);
    await expect(factoryService.requestRule("ADD_RULE", "guide", "short")).rejects.toBeInstanceOf(ReportInputError);
    await expect(factoryService.requestRule("ADD_RULE", "guide", "ห้ามใช้ภาษาไทยในกฎเด็ดขาด")).rejects.toBeInstanceOf(ReportInputError);
  });
});

describe("factory API admin guard", () => {
  it("approve without admin cookie is forbidden", async () => {
    const res = await approveRoute(
      new Request("http://x/api/factory/jobs/abc/approve", { method: "POST", body: JSON.stringify({ part: "guide" }) }),
      { params: Promise.resolve({ id: "abc" }) },
    );
    expect(res.status).toBe(403);
  });

  it("rules POST without admin cookie is forbidden", async () => {
    const res = await rulesRoute(
      new Request("http://x/api/factory/rules", { method: "POST", body: JSON.stringify({ kind: "ADD_RULE", role: "guide", text: "Valid rule text here." }) }),
    );
    expect(res.status).toBe(403);
  });
});
