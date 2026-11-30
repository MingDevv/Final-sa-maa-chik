import { z } from "zod";
import { assertAdmin, fail, handleApiError, ok } from "@/server/api-helpers";
import { FactoryStateError } from "@/server/factory/factory-service";
import { ReportBusyError, ReportInputError } from "@/server/factory/report-service";

export const partSchema = z.enum(["guide", "cheatsheet", "answerKey", "questions"]);

/** ห่อ action ของโรงงาน: เช็กแอดมิน → อ่าน body ตาม schema → ทำงาน → ตอบ ok/fail */
export const factoryAction =
  <S extends z.ZodTypeAny>(schema: S, run: (jobId: string, body: z.infer<S>) => Promise<unknown>) =>
  async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
    try {
      assertAdmin(req);
      const { id } = await params;
      const text = await req.text();
      const body = schema.parse(text ? JSON.parse(text) : {});
      await run(id, body);
      return ok({ id });
    } catch (error) {
      if (error instanceof FactoryStateError) return fail(error.message, 409);
      if (error instanceof ReportInputError) return fail(error.message, 400);
      if (error instanceof ReportBusyError) return fail(error.message, 409);
      if (error instanceof SyntaxError) return fail("รูปแบบคำขอไม่ถูกต้อง", 400);
      return handleApiError(error);
    }
  };
