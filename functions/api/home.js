import { errorResponse, getAniListPage, jsonResponse } from "./_shared.js";

export async function onRequestGet() {
  try {
    const [popular, latest] = await Promise.all([
      getAniListPage({ page: 1, perPage: 18, sort: ["POPULARITY_DESC"] }),
      getAniListPage({ page: 1, perPage: 18, sort: ["UPDATED_AT_DESC"] }),
    ]);
    return jsonResponse({ popular: popular.items, latest: latest.items }, 200, 120);
  } catch (err) {
    console.error("home error:", err);
    return errorResponse("Unable to load home feed right now.", 502);
  }
}
