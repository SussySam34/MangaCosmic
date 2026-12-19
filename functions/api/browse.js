import { errorResponse, getAniListPage, jsonResponse, parseIntParam } from "./_shared.js";

export async function onRequestGet(context) {
  try {
    const qs = new URL(context.request.url).searchParams;
    const sort = qs.get("sort") || "Popularity";
    const offset = parseIntParam(qs.get("offset"), 0);
    const limit = parseIntParam(qs.get("limit"), 24);
    const text = qs.get("text") || "";
    const tag = qs.get("tag") || "";
    const status = qs.get("status") || "";
    const type = qs.get("type") || "";
    const trending = (qs.get("view") || "").toLowerCase() === "trending";

    const statusCode = status === "Ongoing" ? "RELEASING" : status === "Complete" ? "FINISHED" : "";
    const country = type === "Manhwa" ? "KR" : type === "Manhua" ? "CN" : type === "Manga" ? "JP" : "";

    let sortValues;
    if (trending && sort === "Popularity") sortValues = ["TRENDING_DESC", "POPULARITY_DESC"];
    else if (sort === "Latest Updates") sortValues = ["UPDATED_AT_DESC"];
    else if (sort === "Newest Additions") sortValues = ["ID_DESC"];
    else if (sort === "Alphabetical") sortValues = ["TITLE_ROMAJI"];
    else sortValues = ["POPULARITY_DESC"];

    const perPage = Math.max(1, Math.min(50, limit));
    const page = Math.max(1, Math.floor(offset / perPage) + 1);
    const result = await getAniListPage({ page, perPage, search: text, genre: tag, status: statusCode, country, sort: sortValues });
    return jsonResponse(result, 200, 120);
  } catch (err) {
    console.error("browse error:", err);
    return errorResponse("Unable to load browse results right now.", 502);
  }
}
