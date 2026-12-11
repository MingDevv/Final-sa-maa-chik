import { attemptService } from "@/server/services/attempt-service";
import { handleApiError, ok } from "@/server/api-helpers";
import { getSession } from "@/server/session";
import { startAttemptSchema } from "@/lib/validation";
import { ensureEnglishContent, ENGLISH_QUESTION_SET_ID } from "@/server/auto-seed-english";
import { ensureBio2Content, isBio2SetId } from "@/server/auto-seed-bio2";

export async function POST(request: Request) {
  try {
    const body = startAttemptSchema.parse(await request.json());
    const session = await getSession();

    if (body.setId === ENGLISH_QUESTION_SET_ID || body.setId.includes("english")) {
      await ensureEnglishContent();
    }
    if (isBio2SetId(body.setId)) {
      await ensureBio2Content();
    }

    let attemptId = await attemptService.start({
      setId: body.setId,
      mode: body.mode,
      owner: session.ownerKey,
      retrySessionId: body.retrySessionId,
    });

    if (!attemptId && (body.setId === ENGLISH_QUESTION_SET_ID || body.setId.includes("english"))) {
      await ensureEnglishContent();
      attemptId = await attemptService.start({
        setId: body.setId,
        mode: body.mode,
        owner: session.ownerKey,
        retrySessionId: body.retrySessionId,
      });
    }

    if (!attemptId) return handleApiError(new Error("NOT_FOUND"));
    return ok({ attemptId });
  } catch (error) {
    return handleApiError(error);
  }
}
