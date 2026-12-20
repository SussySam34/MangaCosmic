import { jsonResponse, titleMatchScore } from "./_shared.js";

const TMDB_API_BASE = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/";
const TMDB_BACKDROP_SIZE = "w1280"; // High-res 1280px landscape hero banner; fast to load
const ANIMATION_GENRE_ID = 16;

function getTmdbAuth(env) {
  const bearer = String(env?.TMDB_READ_ACCESS_TOKEN || "").trim();
  const apiKey = String(env?.TMDB_API_KEY || "").trim();
  if (bearer) {
    return {
      configured: true,
      headers: {
        Authorization: `Bearer ${bearer}`,
        Accept: "application/json",
      },
      apiKey: "",
    };
  }
  if (apiKey) {
    return {
      configured: true,
      headers: { Accept: "application/json" },
      apiKey,
    };
  }
  return { configured: false, headers: {}, apiKey: "" };
}

async function tmdbGet(path, params, auth) {
  const url = new URL(`${TMDB_API_BASE}${path}`);
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  if (auth.apiKey) url.searchParams.set("api_key", auth.apiKey);

  const res = await fetch(url.toString(), { headers: auth.headers });
  if (!res.ok) return null;
  return res.json();
}

function pickBestBackdrop(results, queryTitles) {
  if (!Array.isArray(results) || results.length === 0) return null;
  let best = null;
  let bestScore = -1;

  for (const item of results) {
    if (!item?.backdrop_path) continue;
    const candidateNames = [item.name, item.original_name, item.title, item.original_title].filter(Boolean);
    let titleScore = 0;
    for (const q of queryTitles) {
      for (const c of candidateNames) {
        const s = titleMatchScore(q, c);
        if (s > titleScore) titleScore = s;
      }
    }
    if (titleScore < 0.55) continue;

    const isAnimation = Array.isArray(item.genre_ids) && item.genre_ids.includes(ANIMATION_GENRE_ID);
    const totalScore = titleScore + (isAnimation ? 0.35 : 0) + Math.min(Number(item.popularity || 0) / 1000, 0.15);

    if (totalScore > bestScore) {
      bestScore = totalScore;
      best = item;
    }
  }

  return best?.backdrop_path ? `${TMDB_IMAGE_BASE}${TMDB_BACKDROP_SIZE}${best.backdrop_path}` : null;
}

async function findBackdropForItem(item, auth) {
  const titles = [item?.titleEnglish, item?.title, item?.titleRomaji]
    .map((t) => String(t || "").trim())
    .filter(Boolean);
  const uniqueTitles = [...new Set(titles)];
  if (!uniqueTitles.length) return null;

  const primaryQuery = uniqueTitles[0];

  // 1. Prefer TV anime/series results (most adapted manga are TV series)
  const tvData = await tmdbGet(
    "/search/tv",
    { query: primaryQuery, include_adult: "false", language: "en-US", page: 1 },
    auth
  );
  const tvBackdrop = pickBestBackdrop(tvData?.results, uniqueTitles);
  if (tvBackdrop) return tvBackdrop;

  // 2. Fallback to Movie results
  const movieData = await tmdbGet(
    "/search/movie",
    { query: primaryQuery, include_adult: "false", language: "en-US", page: 1 },
    auth
  );
  return pickBestBackdrop(movieData?.results, uniqueTitles);
}

export async function onRequestGet({ request, env }) {
  const auth = getTmdbAuth(env);
  if (!auth.configured) {
    return jsonResponse({ configured: false, backdrop: null }, 200, 300);
  }
  const url = new URL(request.url);
  const title = url.searchParams.get("title") || "";
  if (!title.trim()) {
    return jsonResponse({ configured: true, backdrop: null }, 200, 300);
  }
  try {
    const backdrop = await findBackdropForItem(
      {
        title,
        titleEnglish: url.searchParams.get("titleEnglish") || "",
        titleRomaji: url.searchParams.get("titleRomaji") || "",
      },
      auth
    );
    return jsonResponse({ configured: true, backdrop }, 200, 86400);
  } catch {
    return jsonResponse({ configured: true, backdrop: null }, 200, 300);
  }
}

export async function onRequestPost({ request, env }) {
  const auth = getTmdbAuth(env);
  if (!auth.configured) {
    return jsonResponse({ configured: false, images: {} }, 200, 300);
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ configured: true, images: {} }, 400, 0);
  }

  const rawItems = Array.isArray(body?.items) ? body.items.slice(0, 15) : [];
  if (!rawItems.length) {
    return jsonResponse({ configured: true, images: {} }, 200, 3600);
  }

  try {
    const pairs = await Promise.all(
      rawItems.map(async (item) => {
        const id = String(item?.id || "");
        if (!id) return null;
        const backdrop = await findBackdropForItem(item, auth);
        return backdrop ? [id, backdrop] : null;
      })
    );

    const images = {};
    for (const pair of pairs) {
      if (pair) images[pair[0]] = pair[1];
    }

    return jsonResponse({ configured: true, images }, 200, 86400);
  } catch {
    return jsonResponse({ configured: true, images: {} }, 200, 300);
  }
}
