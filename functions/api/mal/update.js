import { errorResponse, jsonResponse } from "../_shared.js";
import {
  ensureFreshSession,
  isValidStatus,
  malApiFetch,
  withSetCookie,
} from "./_mal.js";

async function handleUpdateOrDelete({ request, env, isDeleteMethod = false }) {
  const { cfg, session: initialSession, refreshedCookie: initialCookie } =
    await ensureFreshSession(request, env);

  if (!cfg.configured) {
    return errorResponse("MyAnimeList OAuth is not configured.", 503);
  }
  if (!initialSession) {
    return errorResponse("Not connected to MyAnimeList.", 401);
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    const url = new URL(request.url);
    body = { malId: url.searchParams.get("malId") };
  }

  const malId = Number.parseInt(String(body?.malId || ""), 10);
  if (!Number.isFinite(malId) || malId <= 0) {
    return withSetCookie(errorResponse("Invalid MyAnimeList manga ID.", 400), initialCookie);
  }

  const shouldRemove = isDeleteMethod || body?.remove === true;

  try {
    if (shouldRemove) {
      const { res, refreshedCookie } = await malApiFetch(
        `/manga/${malId}/my_list_status`,
        initialSession,
        cfg,
        { method: "DELETE" }
      );
      if (!res.ok && res.status !== 404) {
        return withSetCookie(
          errorResponse("Failed to remove series from MyAnimeList.", res.status),
          refreshedCookie || initialCookie
        );
      }
      return withSetCookie(
        jsonResponse({ ok: true, removed: true, malId }, 200, 0),
        refreshedCookie || initialCookie
      );
    }

    const params = new URLSearchParams();
    if (body?.status !== undefined && body?.status !== "") {
      if (!isValidStatus(body.status)) {
        return withSetCookie(errorResponse("Invalid list status value.", 400), initialCookie);
      }
      params.set("status", String(body.status));
    }
    if (body?.score !== undefined && body?.score !== null && body?.score !== "") {
      const score = Number.parseInt(String(body.score), 10);
      if (!Number.isFinite(score) || score < 0 || score > 10) {
        return withSetCookie(errorResponse("Score must be between 0 and 10.", 400), initialCookie);
      }
      params.set("score", String(score));
    }
    if (body?.numChaptersRead !== undefined && body?.numChaptersRead !== null) {
      const ch = Number.parseInt(String(body.numChaptersRead), 10);
      if (Number.isFinite(ch) && ch >= 0) params.set("num_chapters_read", String(ch));
    }
    if (body?.isRereading !== undefined) {
      params.set("is_rereading", body.isRereading ? "true" : "false");
    }

    if ([...params.keys()].length === 0) {
      return withSetCookie(errorResponse("No valid fields provided to update.", 400), initialCookie);
    }

    const { res, refreshedCookie } = await malApiFetch(
      `/manga/${malId}/my_list_status`,
      initialSession,
      cfg,
      {
        method: "PUT",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      }
    );

    if (res.status === 401) {
      return withSetCookie(
        errorResponse("MyAnimeList session expired. Please reconnect.", 401),
        refreshedCookie || initialCookie
      );
    }
    if (!res.ok) {
      return withSetCookie(
        errorResponse("Failed to update MyAnimeList entry.", res.status),
        refreshedCookie || initialCookie
      );
    }

    const updated = await res.json();
    return withSetCookie(
      jsonResponse({ ok: true, malId, listStatus: updated }, 200, 0),
      refreshedCookie || initialCookie
    );
  } catch {
    return withSetCookie(errorResponse("Unable to reach MyAnimeList API.", 502), initialCookie);
  }
}

export async function onRequestPut(ctx) {
  return handleUpdateOrDelete({ ...ctx, isDeleteMethod: false });
}

export async function onRequestPost(ctx) {
  return handleUpdateOrDelete({ ...ctx, isDeleteMethod: false });
}

export async function onRequestDelete(ctx) {
  return handleUpdateOrDelete({ ...ctx, isDeleteMethod: true });
}
