import { z } from "zod";
import { factoryService } from "@/server/factory/factory-service";
import { factoryAction, partSchema } from "@/server/factory/route-helpers";

/** POST อนุมัติส่วนหนึ่งของร่าง (guide | cheatsheet | answerKey | questions) */
export const POST = factoryAction(z.object({ part: partSchema }), (id, body) => factoryService.approvePart(id, body.part));
