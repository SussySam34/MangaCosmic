import { errorResponse, jsonResponse } from "../_shared.js";
import {
  ensureFreshSession,
  isHentaiEntry,
  malApiFetch,
  withSetCookie,
} from "./_mal.js";

const MAX_PAGES = 10;

export async function onRequestGet({ request, env }) {
  const { cfg, session: initialSession, refreshedCookie: initialCookie } =
    await ensureFreshSession(request, env);

  if (!cfg.configured) {
    return errorResponse("MyAnimeList OAuth is not configured.", 503);
  }
  if (!initialSession) {
    return errorResponse("Not connected to MyAnimeList.", 401);
  }

  let session = initialSession;
  let refreshedCookie = initialCookie;
  const hentaiItems = [];
  let nextUrl =
    "/users/@me/mangalist?fields=list_status,genres,nsfw,num_chapters,alternative_titles,mean,status&nsfw=true&limit=1000&sort=list_updated_at";
  let pages = 0;

  try {
    while (nextUrl && pages < MAX_PAGES) {
      pages++;
      const { res, session: nextSess, refreshedCookie: newCookie } =
        await malApiFetch(nextUrl, session, cfg);
      session = nextSess;
      if (newCookie) refreshedCookie = newCookie;

      if (res.status === 401) {
        return withSetCookie(errorResponse("MyAnimeList session expired. Please reconnect.", 401), refreshedCookie);
      }
      if (!res.ok) {
        return withSetCookie(errorResponse("Failed to load MyAnimeList manga list.", res.status), refreshedCookie);
      }

      const data = await res.json();
      const rows = Array.isArray(data?.data) ? data.data : [];

      for (const row of rows) {
        const node = row?.node;
        // STRICT HENTAI-ONLY FILTER: ignore every non-Hentai series from the user's MAL account
        if (!isHentaiEntry(node)) continue;

        const ls = row?.list_status || {};
        hentaiItems.push({
          malId: Number(node.id),
          title: String(node.title || ""),
          titleEnglish: String(node.alternative_titles?.en || ""),
          titleJapanese: String(node.alternative_titles?.ja || ""),
          cover: String(node.main_picture?.large || node.main_picture?.medium || ""),
          numChapters: node.num_chapters ?? null,
          mean: node.mean ?? null,
          genres: Array.isArray(node.genres) ? node.genres.map((g) => g.name).filter(Boolean) : [],
          status: String(ls.status || "reading"),
          score: Number(ls.score || 0),
          numChaptersRead: Number(ls.num_chapters_read || 0),
          isRereading: Boolean(ls.is_rereading),
          numTimesRereading: Number(ls.num_times_rereading || 0),
          updatedAt: String(ls.updated_at || ""),
        });
      }

      nextUrl =
        data?.paging?.next && String(data.paging.next).startsWith("https://api.myanimelist.net/v2/")
          ? String(data.paging.next)
          : "";
    }

    const resp = jsonResponse(
      {
        items: hentaiItems,
        count: hentaiItems.length,
        filter: "hentai_only",
        user: session.user || null,
      },
      200,
      0
    );
    return withSetCookie(resp, refreshedCookie);
  } catch {
    return withSetCookie(errorResponse("Unable to reach MyAnimeList API.", 502), refreshedCookie);
  }
}
