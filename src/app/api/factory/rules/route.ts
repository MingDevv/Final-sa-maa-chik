import { z } from "zod";
import { assertAdmin, fail, handleApiError, ok } from "@/server/api-helpers";
import { factoryService } from "@/server/factory/factory-service";
import { RULE_ROLES, ReportInputError } from "@/server/factory/report-service";

const bodySchema = z.object({
  kind: z.enum(["ADD_RULE", "REMOVE_RULE"]),
  role: z.enum(RULE_ROLES),
  text: z.string().min(1).max(200),
});

/** POST สั่ง Mac เพิ่มหรือลบบรรทัดกฎ (ไม่ผูกงาน, ไม่ใช้โควตา) */
export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const text = await req.text();
    const body = bodySchema.parse(text ? JSON.parse(text) : {});
    const created = await factoryService.requestRule(body.kind, body.role, body.text);
    return ok({ id: created.id });
  } catch (error) {
    if (error instanceof ReportInputError) return fail(error.message, 400);
    if (error instanceof SyntaxError) return fail("รูปแบบคำขอไม่ถูกต้อง", 400);
    return handleApiError(error);
  }
}
