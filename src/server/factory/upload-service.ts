/**
 * โรงงาน: ไฟล์ที่ส่งเข้าโรงงานจากหน้าเว็บ (/factory/uploads)
 * เก็บไฟล์ใน DB ชั่วคราว → Mac ดึงไปเขียนใน ~/โรงงาน/รับเข้า แล้วลบไฟล์ทิ้ง
 */
import { db } from "@/lib/db";

export const MAX_FILES = 12;
export const MAX_FILE_BYTES = 2_800_000; // ต่อไฟล์ (base64 ในคำขอ ≈ 3.7MB ใต้ลิมิต 4.5MB ของ Vercel)
export const MAX_TOTAL_BYTES = 12_000_000;
export const ALLOWED_MIME = [
  "image/jpeg",
  "image/png",
  "image/heic",
  "image/heif",
  "image/webp",
  "application/pdf",
] as const;

/** ชื่อโฟลเดอร์รับเข้า: <รหัสวิชา>-<บท>[-<แผ่น>] — ห้ามมี "-" ในบท/แผ่น (ใช้เป็นตัวคั่น) */
export const folderPart = (raw: string) =>
  raw
    .replace(/[\\/]/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);

export const buildFolderName = (subjectCode: string, chapter: string, sheetTitle?: string | null) =>
  [subjectCode, folderPart(chapter), sheetTitle ? folderPart(sheetTitle) : ""].filter(Boolean).join("-");

export type UploadRow = {
  id: string;
  folderName: string;
  subjectCode: string;
  chapter: string;
  sheetTitle: string;
  note: string | null;
  status: string;
  fileCount: number;
  totalBytes: number;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
};

export const uploadService = {
  async create(input: { subjectCode: string; chapter: string; sheetTitle?: string; note?: string }) {
    const subject = await db.subject.findUnique({ where: { code: input.subjectCode } });
    if (!subject) throw new Error("SUBJECT_NOT_FOUND");
    const chapter = folderPart(input.chapter);
    if (!chapter) throw new Error("CHAPTER_REQUIRED");
    const folderName = buildFolderName(subject.code, chapter, input.sheetTitle);
    if (folderName.length > 120) throw new Error("FOLDER_NAME_TOO_LONG");
    return db.factoryUpload.create({
      data: {
        folderName,
        subjectCode: subject.code,
        chapter,
        sheetTitle: input.sheetTitle?.trim().slice(0, 80) || chapter,
        note: input.note?.trim().slice(0, 500) || null,
      },
    });
  },

  async addFile(id: string, file: { name: string; mime: string; size: number; data: Buffer }) {
    const upload = await db.factoryUpload.findUnique({ where: { id } });
    if (!upload) throw new Error("NOT_FOUND");
    if (upload.status !== "DRAFT") throw new Error("UPLOAD_CLOSED");
    if (!(ALLOWED_MIME as readonly string[]).includes(file.mime)) throw new Error("FILE_TYPE");
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) throw new Error("FILE_TOO_LARGE");
    if (upload.fileCount >= MAX_FILES) throw new Error("TOO_MANY_FILES");
    if (upload.totalBytes + file.size > MAX_TOTAL_BYTES) throw new Error("UPLOAD_TOO_LARGE");
    const name = (file.name || "scan").replace(/[\\/]/g, " ").trim().slice(0, 80) || "scan";
    const created = await db.factoryUploadFile.create({
      data: { uploadId: id, name, mime: file.mime, size: file.size, data: new Uint8Array(file.data) },
    });
    await db.factoryUpload.update({
      where: { id },
      data: { fileCount: { increment: 1 }, totalBytes: { increment: file.size } },
    });
    return { id: created.id, name: created.name };
  },

  async complete(id: string) {
    const upload = await db.factoryUpload.findUnique({ where: { id } });
    if (!upload) throw new Error("NOT_FOUND");
    if (upload.status === "DRAFT") {
      if (upload.fileCount === 0) throw new Error("EMPTY_UPLOAD");
      return db.factoryUpload.update({ where: { id }, data: { status: "PENDING" } });
    }
    return upload;
  },

  async list(limit = 20): Promise<UploadRow[]> {
    const rows = await db.factoryUpload.findMany({
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(limit, 1), 50),
      select: {
        id: true,
        folderName: true,
        subjectCode: true,
        chapter: true,
        sheetTitle: true,
        note: true,
        status: true,
        fileCount: true,
        totalBytes: true,
        error: true,
        createdAt: true,
        finishedAt: true,
      },
    });
    return rows;
  },

  async cancel(id: string) {
    const upload = await db.factoryUpload.findUnique({ where: { id } });
    if (!upload) throw new Error("NOT_FOUND");
    if (upload.status !== "DRAFT" && upload.status !== "ERROR") throw new Error("UPLOAD_BUSY");
    await db.factoryUpload.delete({ where: { id } });
  },

  async retry(id: string) {
    const upload = await db.factoryUpload.findUnique({ where: { id } });
    if (!upload) throw new Error("NOT_FOUND");
    if (upload.status !== "ERROR") throw new Error("UPLOAD_NOT_FAILED");
    return db.factoryUpload.update({ where: { id }, data: { status: "PENDING", error: null } });
  },
};
