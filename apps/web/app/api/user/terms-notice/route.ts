import { NextResponse } from "next/server";
import { requireSessionUser } from "../../../../lib/get-session-user";
import { applyRateLimit } from "../../../../lib/rate-limit";
import { parseBody, termsNoticeEventSchema } from "../../../../lib/api-schemas";
import {
  apiBadRequest,
  apiError,
  apiSuccess,
  safeJsonParse,
} from "../../../../lib/api-response";
import {
  acceptAnnouncedTerms,
  markTermsNoticeShown,
  pendingTermsNotice,
  postponeTermsNotice,
} from "../../../../lib/terms-notice";
import { announcedTerms } from "../../../../lib/terms-notice-settings";

const RECORD_EVENT = {
  shown: markTermsNoticeShown,
  later: postponeTermsNotice,
  accept: acceptAnnouncedTerms,
};

function logFailure(method: string, err: unknown): void {
  let reason = err;
  if (err instanceof Error) reason = err.message;
  console.error(`[api/user/terms-notice] ${method} failed:`, reason);
}

/**
 * GET /api/user/terms-notice — The notice about new Terms to show this user
 *
 * `notice` is null when there is nothing to show, which is always so on an
 * installation without the TERMS_UPDATE_NOTICE_* settings.
 */
export async function GET() {
  let user;
  try {
    user = await requireSessionUser();
  } catch (response) {
    return response as NextResponse;
  }

  const rateLimited = applyRateLimit(user.id, "authenticated");
  if (rateLimited) return rateLimited;

  try {
    const notice = await pendingTermsNotice(user);
    return apiSuccess({ notice });
  } catch (err) {
    logFailure("GET", err);
    return apiError("Failed to fetch the notice");
  }
}

/**
 * POST /api/user/terms-notice — Record that the notice was on the screen, was
 * put off, or that the user accepted the new Terms
 *
 * Answers the notice to show from now on, like GET.
 */
export async function POST(req: Request) {
  let user;
  try {
    user = await requireSessionUser();
  } catch (response) {
    return response as NextResponse;
  }

  const rateLimited = applyRateLimit(user.id, "authenticated");
  if (rateLimited) return rateLimited;

  const jsonResult = await safeJsonParse(req);
  if (!jsonResult.ok) return jsonResult.response;
  const validation = parseBody(termsNoticeEventSchema, jsonResult.data);
  if (!validation.success) return apiBadRequest(validation.error);
  const { event, version } = validation.data;

  // A tab left open may still show the notice about an older version.
  const terms = announcedTerms();
  if (terms?.version !== version) {
    return apiError("There is no notice about this version of the Terms.", 409);
  }

  try {
    await RECORD_EVENT[event](user.id, terms);
    const notice = await pendingTermsNotice(user);
    return apiSuccess({ notice });
  } catch (err) {
    logFailure("POST", err);
    return apiError("Failed to record the answer");
  }
}
