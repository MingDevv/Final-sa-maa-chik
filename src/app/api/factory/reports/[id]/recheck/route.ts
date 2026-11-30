import { z } from "zod";
import { reportService } from "@/server/factory/report-service";
import { factoryAction } from "@/server/factory/route-helpers";

/** POST ส่งกลับให้โรงงานตรวจใหม่อีกครั้ง พร้อมหมายเหตุ (ถ้ามี) */
export const POST = factoryAction(
  z.object({ note: z.string().max(500).optional() }),
  (id, body) => reportService.recheck(id, body.note),
);
