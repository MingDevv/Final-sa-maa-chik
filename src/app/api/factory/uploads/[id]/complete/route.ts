import { assertAdmin, fail, handleApiError, ok } from "@/server/api-helpers";
import { uploadService } from "@/server/factory/upload-service";

const ERROR_TH: Record<string, [string, number]> = {
  NOT_FOUND: ["ไม่พบชุดอัปโหลด", 404],
  EMPTY_UPLOAD: ["ยังไม่มีไฟล์ในชุดนี้", 422],
};

/** ปิดชุดอัปโหลด → เข้าคิวให้ Mac หยิบไปผลิต */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertAdmin(req);
    const { id } = await params;
    const upload = await uploadService.complete(id);
    return ok({ id: upload.id, status: upload.status, folderName: upload.folderName });
  } catch (error) {
    const key = error instanceof Error ? error.message : "";
    const mapped = ERROR_TH[key];
    if (mapped) return fail(mapped[0], mapped[1]);
    return handleApiError(error);
  }
}
