import { errorResponse, jsonResponse, parseIntParam, postAniList } from "./_shared.js";

export async function onRequestGet(context) {
  try {
    const qs = new URL(context.request.url).searchParams;
    const offset = parseIntParam(qs.get("offset"), 0);
    const limit = parseIntParam(qs.get("limit"), 24);
    const text = (qs.get("text") || "").trim();

    const perPage = Math.max(1, Math.min(50, limit));
    const page = Math.max(1, Math.floor(offset / perPage) + 1);

    const query = `
query ($page: Int, $perPage: Int, $search: String) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    characters(search: $search, sort: FAVOURITES_DESC) {
      id
      name { full native }
      image { large }
      favourites
      siteUrl
      media(sort: POPULARITY_DESC, type: MANGA, perPage: 1) {
        nodes { id title { romaji english } }
      }
    }
  }
}`;
    const variables = { page, perPage };
    if (text) variables.search = text;

    const root = await postAniList(query, variables);
    const pageObj = root?.data?.Page || {};
    const pageInfo = pageObj?.pageInfo || {};
    const chars = Array.isArray(pageObj?.characters) ? pageObj.characters : [];

    const items = chars.map((c) => {
      const node = c?.media?.nodes?.[0];
      return {
        id: String(c.id || ""),
        name: c.name?.full || "",
        nativeName: c.name?.native || "",
        image: c.image?.large || "",
        favourites: c.favourites ?? 0,
        siteUrl: c.siteUrl || "",
        mediaId: node?.id ? String(node.id) : "",
        mediaTitle: node?.title?.english || node?.title?.romaji || "",
      };
    });

    return jsonResponse({ items, hasNextPage: Boolean(pageInfo.hasNextPage) }, 200, 120);
  } catch (err) {
    console.error("characters error:", err);
    return errorResponse("Unable to load characters right now.", 502);
  }
}
