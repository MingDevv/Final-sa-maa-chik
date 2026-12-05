import { z } from "zod";
import { assertAdmin, fail, handleApiError, ok } from "@/server/api-helpers";
import { uploadService } from "@/server/factory/upload-service";

const createSchema = z.object({
  subjectCode: z.string().min(1).max(20),
  chapter: z.string().min(1).max(60),
  sheetTitle: z.string().max(80).optional(),
  note: z.string().max(500).optional(),
});

const ERROR_TH: Record<string, [string, number]> = {
  SUBJECT_NOT_FOUND: ["ไม่พบวิชานี้ในระบบ", 404],
  CHAPTER_REQUIRED: ["กรุณาใส่ชื่อบท/หัวข้อ", 422],
  FOLDER_NAME_TOO_LONG: ["ชื่อบท/แผ่นยาวเกินไป", 422],
};

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    return ok(await uploadService.list());
  } catch (error) {
    return handleApiError(error);
  }
}

/** สร้างชุดอัปโหลด (ยังไม่ส่ง) — จากนั้นอัปไฟล์ทีละไฟล์แล้วกด complete */
export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const body = createSchema.parse(await req.json());
    const upload = await uploadService.create(body);
    return ok({ id: upload.id, folderName: upload.folderName });
  } catch (error) {
    const key = error instanceof Error ? error.message : "";
    const mapped = ERROR_TH[key];
    if (mapped) return fail(mapped[0], mapped[1]);
    return handleApiError(error);
  }
}
