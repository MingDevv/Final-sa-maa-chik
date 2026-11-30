import { z } from "zod";
import { reportService } from "@/server/factory/report-service";
import { factoryAction } from "@/server/factory/route-helpers";

/** POST อนุมัติการแก้: แก้ข้อมูลจริงบนเว็บ และเพิ่มกฎลง Mac (ถ้าติ๊ก) */
export const POST = factoryAction(
  z.object({ addRule: z.boolean(), ruleText: z.string().max(200).optional() }),
  (id, body) => reportService.apply(id, body),
);
