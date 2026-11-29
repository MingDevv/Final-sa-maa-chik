import { z } from "zod";
import { assertAdmin, fail, handleApiError, ok } from "@/server/api-helpers";
import { ReportBusyError, ReportInputError, reportService } from "@/server/factory/report-service";

const bodySchema = z.object({
  target: z.enum(["QUESTION", "GUIDE", "CHEATSHEET", "ANSWER_KEY"]),
  sheetId: z.string().min(1).max(100).optional(),
  questionId: z.string().min(1).max(100).optional(),
  exerciseId: z.string().min(1).max(100).optional(),
  quote: z.string().max(500).optional(),
  message: z.string().trim().min(1).max(1000),
});

export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const text = await req.text();
    const body = bodySchema.parse(text ? JSON.parse(text) : {});
    return ok(await reportService.create(body));
  } catch (error) {
    if (error instanceof ReportInputError) return fail(error.message, 400);
    if (error instanceof ReportBusyError) return fail(error.message, 409);
    if (error instanceof SyntaxError) return fail("รูปแบบคำขอไม่ถูกต้อง", 400);
    return handleApiError(error);
  }
}
