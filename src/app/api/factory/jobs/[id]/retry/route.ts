import { z } from "zod";
import { factoryService } from "@/server/factory/factory-service";
import { factoryAction } from "@/server/factory/route-helpers";

/** POST ลองใหม่ (งานที่รอตัดสิน/ล้มเหลว) — useBigModel = ใช้โมเดลใหญ่ขึ้น */
export const POST = factoryAction(
  z.object({ useBigModel: z.boolean().default(true), note: z.string().max(500).optional() }),
  (id, body) => factoryService.retry(id, body),
);
