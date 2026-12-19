import { errorResponse, getAniListPage, jsonResponse } from "./_shared.js";

export async function onRequestGet(context) {
  try {
    const q = (new URL(context.request.url).searchParams.get("q") || "").trim();
    if (!q) {
      return jsonResponse({ items: [] }, 200, 60);
    }
    const result = await getAniListPage({
      page: 1,
      perPage: 8,
      search: q,
      sort: ["SEARCH_MATCH", "POPULARITY_DESC"],
    });
    return jsonResponse(result, 200, 60);
  } catch (err) {
    console.error("quick-search error:", err);
    return errorResponse("Search is temporarily unavailable.", 502);
  }
}
