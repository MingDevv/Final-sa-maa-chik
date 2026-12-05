import { z } from "zod";
import { assertAdmin, fail, handleApiError, ok } from "@/server/api-helpers";
import { uploadService } from "@/server/factory/upload-service";

const patchSchema = z.object({ action: z.literal("retry") });

const ERROR_TH: Record<string, [string, number]> = {
  NOT_FOUND: ["ไม่พบชุดอัปโหลด", 404],
  UPLOAD_BUSY: ["ชุดนี้ Mac กำลังทำงานอยู่ ยกเลิกไม่ได้", 409],
  UPLOAD_NOT_FAILED: ["ชุดนี้ไม่ได้ผิดพลาด", 409],
};

/** ยกเลิกชุดที่ยังไม่อัปเสร็จ/ที่ผิดพลาด (ลบไฟล์ทิ้ง) */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertAdmin(req);
    const { id } = await params;
    await uploadService.cancel(id);
    return ok({ cancelled: true });
  } catch (error) {
    const key = error instanceof Error ? error.message : "";
    const mapped = ERROR_TH[key];
    if (mapped) return fail(mapped[0], mapped[1]);
    return handleApiError(error);
  }
}

/** ลองส่งใหม่หลัง Mac เขียนไฟล์ไม่สำเร็จ */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertAdmin(req);
    const { id } = await params;
    patchSchema.parse(await req.json());
    const upload = await uploadService.retry(id);
    return ok({ id: upload.id, status: upload.status });
  } catch (error) {
    const key = error instanceof Error ? error.message : "";
    const mapped = ERROR_TH[key];
    if (mapped) return fail(mapped[0], mapped[1]);
    return handleApiError(error);
  }
}
