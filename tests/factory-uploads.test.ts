/**
 * โรงงาน: ไฟล์ที่ส่งจากหน้าเว็บ (/factory/uploads)
 * buildFolderName = pure; ที่เหลือต้องมี DB (skip พร้อมเหตุผลถ้าต่อไม่ได้)
 */
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import { db } from "@/lib/db";
import { finishUpload, takeUploads } from "@/server/factory/bridge-core";
import { buildFolderName, folderPart, uploadService } from "@/server/factory/upload-service";

const SUBJECT = "ค31101";
let dbReady = false;
const ids: string[] = [];

const skipBecause = (ctx: TestContext, reason: string) => {
  console.warn(`⏭️ skip: ${reason}`);
  ctx.skip();
};

beforeAll(async () => {
  dbReady = await db.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
});

afterAll(async () => {
  if (ids.length) await db.factoryUpload.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

describe("ชื่อโฟลเดอร์รับเข้า", () => {
  it("ตัด - ในบทออก เพราะใช้เป็นตัวคั่น", () => {
    expect(folderPart("3.1-3.11 ฟังก์ชัน")).toBe("3.1 3.11 ฟังก์ชัน");
    expect(buildFolderName("ค31101", "บทที่ 3", "ใบงาน 2")).toBe("ค31101-บทที่ 3-ใบงาน 2");
    expect(buildFolderName("ค31101", "บทที่ 3")).toBe("ค31101-บทที่ 3");
  });

  it("ตัด slash และจำกัดความยาว", () => {
    expect(folderPart("a/b\\c")).toBe("a b c");
    expect(folderPart("x".repeat(80)).length).toBe(40);
  });
});

describe("อัปโหลด → Mac หยิบ → เขียนเสร็จ", () => {
  it("สร้างชุด เพิ่มไฟล์ ปิดชุด แล้ว Mac หยิบได้", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DATABASE_URL");
    const upload = await uploadService.create({ subjectCode: SUBJECT, chapter: "ทดสอบอัปโหลด", sheetTitle: "แผ่น 1" });
    ids.push(upload.id);
    expect(upload.folderName).toBe(`${SUBJECT}-ทดสอบอัปโหลด-แผ่น 1`);

    const data = Buffer.from("hello-scan");
    await uploadService.addFile(upload.id, { name: "page1.jpg", mime: "image/jpeg", size: data.length, data });
    await expect(
      uploadService.addFile(upload.id, { name: "bad.exe", mime: "application/zip", size: 3, data: Buffer.from("abc") }),
    ).rejects.toThrow("FILE_TYPE");
    await expect(uploadService.addFile(upload.id, { name: "big.jpg", mime: "image/jpeg", size: 999, data: Buffer.alloc(999) })).resolves.toBeTruthy();

    await uploadService.complete(upload.id);
    await expect(
      uploadService.addFile(upload.id, { name: "late.jpg", mime: "image/jpeg", size: 3, data: Buffer.from("abc") }),
    ).rejects.toThrow("UPLOAD_CLOSED");

    const taken = await takeUploads(db);
    expect(taken?.id).toBe(upload.id);
    expect(taken?.files.map((f) => f.name)).toEqual(["page1.jpg", "big.jpg"]);
    expect(Buffer.from(taken!.files[0].data, "base64").toString()).toBe("hello-scan");

    await finishUpload(db, { id: upload.id, ok: true });
    const done = await db.factoryUpload.findUnique({ where: { id: upload.id }, include: { files: true } });
    expect(done?.status).toBe("DONE");
    expect(done?.files).toHaveLength(0);
  });

  it("ชุดว่างปิดไม่ได้ และชุดที่ Mac หยิบแล้วหยิบซ้ำไม่ได้", async (ctx) => {
    if (!dbReady) return skipBecause(ctx, "ไม่มี DATABASE_URL");
    const upload = await uploadService.create({ subjectCode: SUBJECT, chapter: "ว่าง" });
    ids.push(upload.id);
    await expect(uploadService.complete(upload.id)).rejects.toThrow("EMPTY_UPLOAD");
    expect(await takeUploads(db)).toBeNull();
  });
});
