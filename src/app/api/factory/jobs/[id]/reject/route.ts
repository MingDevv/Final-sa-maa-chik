import { z } from "zod";
import { factoryService } from "@/server/factory/factory-service";
import { factoryAction, partSchema } from "@/server/factory/route-helpers";

/** POST ไม่ผ่าน: ให้โรงงานผลิตส่วนนี้ใหม่ พร้อมเหตุผล (ถ้ามี) */
export const POST = factoryAction(
  z.object({ part: partSchema, note: z.string().max(500).optional() }),
  (id, body) => factoryService.rejectPart(id, body.part, body.note),
);
