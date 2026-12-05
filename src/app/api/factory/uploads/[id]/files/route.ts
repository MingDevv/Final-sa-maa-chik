import { z } from "zod";
import { assertAdmin, fail, handleApiError, ok } from "@/server/api-helpers";
import { MAX_FILE_BYTES, uploadService } from "@/server/factory/upload-service";

export const maxDuration = 30;

const fileSchema = z.object({
  name: z.string().min(1).max(120),
  mime: z.string().min(1).max(80),
  data: z.string().min(1),
});

const ERROR_TH: Record<string, [string, number]> = {
  NOT_FOUND: ["ไม่พบชุดอัปโหลด", 404],
  UPLOAD_CLOSED: ["ชุดนี้ถูกส่งเข้าโรงงานแล้ว", 409],
  FILE_TYPE: ["รับเฉพาะรูป jpg/png/heic/webp หรือ PDF", 415],
  FILE_TOO_LARGE: ["ไฟล์ใหญ่เกิน 2.8 MB ต่อไฟล์", 413],
  TOO_MANY_FILES: ["แนบได้ไม่เกิน 12 ไฟล์ต่อชุด", 422],
  UPLOAD_TOO_LARGE: ["รวมไฟล์ใหญ่เกิน 12 MB — แยกเป็นหลายชุด", 413],
};

/** อัปไฟล์ทีละไฟล์ (base64) เข้าชุดที่สร้างไว้ */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertAdmin(req);
    const { id } = await params;
    const body = fileSchema.parse(await req.json());
    if (body.data.length > Math.ceil((MAX_FILE_BYTES * 4) / 3) + 16) {
      return fail(ERROR_TH.FILE_TOO_LARGE[0], 413);
    }
    const data = Buffer.from(body.data, "base64");
    const file = await uploadService.addFile(id, {
      name: body.name,
      mime: body.mime,
      size: data.byteLength,
      data,
    });
    return ok(file);
  } catch (error) {
    const key = error instanceof Error ? error.message : "";
    const mapped = ERROR_TH[key];
    if (mapped) return fail(mapped[0], mapped[1]);
    return handleApiError(error);
  }
}
