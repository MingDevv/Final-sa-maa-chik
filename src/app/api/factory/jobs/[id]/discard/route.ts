import { z } from "zod";
import { factoryService } from "@/server/factory/factory-service";
import { factoryAction } from "@/server/factory/route-helpers";

/** POST ทิ้งงาน: ร่างที่ยังไม่อนุมัติถูกเก็บเข้ากรุ และ Mac ย้ายโฟลเดอร์ไป เสร็จแล้ว/ทิ้ง */
export const POST = factoryAction(z.object({}), (id) => factoryService.discard(id));
