import { z } from "zod";
import { reportService } from "@/server/factory/report-service";
import { factoryAction } from "@/server/factory/route-helpers";

/** POST ปัดตกรายงานข้อผิด */
export const POST = factoryAction(z.object({}), (id) => reportService.reject(id));
