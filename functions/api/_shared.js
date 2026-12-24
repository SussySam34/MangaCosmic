export const ANILIST_GENRES = new Map([
  ["action", "Action"],
  ["adventure", "Adventure"],
  ["comedy", "Comedy"],
  ["drama", "Drama"],
  ["ecchi", "Ecchi"],
  ["fantasy", "Fantasy"],
  ["hentai", "Hentai"],
  ["horror", "Horror"],
  ["mahou shoujo", "Mahou Shoujo"],
  ["mecha", "Mecha"],
  ["music", "Music"],
  ["mystery", "Mystery"],
  ["psychological", "Psychological"],
  ["romance", "Romance"],
  ["sci-fi", "Sci-Fi"],
  ["slice of life", "Slice of Life"],
  ["sports", "Sports"],
  ["supernatural", "Supernatural"],
  ["thriller", "Thriller"],
]);

const WEEBCENTRAL_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Referer": "https://weebcentral.com/",
  "Accept-Language": "en-US,en;q=0.9",
};

export function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
}

export function jsonResponse(data, status = 200, cacheSeconds = 0) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    ...securityHeaders(),
  };
  if (cacheSeconds > 0) {
    headers["Cache-Control"] = `public, max-age=${cacheSeconds}`;
  } else {
    headers["Cache-Control"] = "no-store";
  }
  return new Response(JSON.stringify(data), { status, headers });
}

export function errorResponse(message, status = 500) {
  return jsonResponse({ error: message }, status, 0);
}

export function parseIntParam(value, fallback) {
  const n = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) ? n : fallback;
}

export function aniListStatusLabel(status) {
  if (status === "RELEASING") return "Ongoing";
  if (status === "FINISHED") return "Complete";
  if (status === "HIATUS") return "Hiatus";
  if (status === "CANCELLED") return "Cancelled";
  if (status === "NOT_YET_RELEASED") return "Not yet released";
  return status || "";
}

export function cleanText(raw) {
  const noTags = String(raw || "").replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(noTags).replace(/\s+/g, " ").trim();
}

export function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)));
}

export async function postAniList(query, variables) {
  let response;
  try {
    response = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
  } catch (postError) {
    const url = new URL("https://graphql.anilist.co");
    url.searchParams.set("query", query);
    url.searchParams.set("variables", JSON.stringify(variables || {}));
    try {
      response = await fetch(url.toString(), { headers: { "Accept": "application/json" } });
    } catch {
      throw postError;
    }
  }

  if (!response.ok && response.status >= 500) {
    const url = new URL("https://graphql.anilist.co");
    url.searchParams.set("query", query);
    url.searchParams.set("variables", JSON.stringify(variables || {}));
    const retry = await fetch(url.toString(), { headers: { "Accept": "application/json" } });
    if (retry.ok) response = retry;
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("AniList is rate limiting requests right now. Please try again in a minute.");
    }
    throw new Error(`AniList returned HTTP ${response.status}. Please try again shortly.`);
  }

  const parsed = await response.json();
  if (Array.isArray(parsed?.errors) && parsed.errors.length > 0) {
    throw new Error(parsed.errors[0]?.message || "AniList request failed.");
  }
  return parsed;
}

export async function getAniListPage({ page, perPage, search = "", genre = "", status = "", country = "", sort = ["POPULARITY_DESC"] }) {
  const normalizedSearch = String(search || "").trim();
  const normalizedGenre = String(genre || "").trim();
  const normalizedStatus = String(status || "").trim();
  let normalizedCountry = String(country || "").trim();

  const varDefs = ["$page:Int", "$perPage:Int", "$sort:[MediaSort]"];
  const mediaArgs = ["type:MANGA", "sort:$sort", "isAdult:false"];
  const variables = { page, perPage, sort };

  if (normalizedSearch) {
    varDefs.push("$search:String");
    mediaArgs.push("search:$search");
    variables.search = normalizedSearch;
  }

  if (normalizedGenre) {
    const canonical = ANILIST_GENRES.get(normalizedGenre.toLowerCase());
    if (canonical) {
      varDefs.push("$genreIn:[String]");
      mediaArgs.push("genre_in:$genreIn");
      variables.genreIn = [canonical];
    } else if (normalizedGenre.toLowerCase() === "manhwa") {
      if (!normalizedCountry) normalizedCountry = "KR";
    } else if (normalizedGenre.toLowerCase() === "manhua") {
      if (!normalizedCountry) normalizedCountry = "CN";
    } else {
      const tagName = normalizedGenre.toLowerCase() === "school life" ? "School" : normalizedGenre;
      varDefs.push("$tagIn:[String]");
      mediaArgs.push("tag_in:$tagIn");
      variables.tagIn = [tagName];
    }
  }

  if (normalizedStatus) {
    varDefs.push("$status:MediaStatus");
    mediaArgs.push("status:$status");
    variables.status = normalizedStatus;
  }

  if (normalizedCountry) {
    varDefs.push("$countryOfOrigin:CountryCode");
    mediaArgs.push("countryOfOrigin:$countryOfOrigin");
    variables.countryOfOrigin = normalizedCountry;
  }

  const query = `query(${varDefs.join(",")}) {
    Page(page:$page,perPage:$perPage) {
      pageInfo { hasNextPage total }
      media(${mediaArgs.join(",")}) {
        id title { english romaji native } coverImage { extraLarge large medium }
        description(asHtml:false) genres status countryOfOrigin format chapters averageScore popularity trending
        startDate { year } siteUrl
      }
    }
  }`;

  const root = await postAniList(query, variables);
  const pageData = root?.data?.Page || {};
  const pageInfo = pageData?.pageInfo || {};
  const mediaList = Array.isArray(pageData?.media) ? pageData.media : [];

  const items = mediaList.map((media) => {
    const c = media.countryOfOrigin || "";
    return {
      id: String(media.id || ""),
      slug: "series",
      title: media.title?.english || media.title?.romaji || media.title?.native || "",
      titleEnglish: media.title?.english || "",
      titleRomaji: media.title?.romaji || "",
      titleNative: media.title?.native || "",
      cover: media.coverImage?.extraLarge || media.coverImage?.large || media.coverImage?.medium || "",
      description: cleanText(media.description),
      tags: Array.isArray(media.genres) ? media.genres.filter(Boolean) : [],
      status: aniListStatusLabel(media.status),
      type: c === "KR" ? "Manhwa" : c === "CN" ? "Manhua" : c === "JP" ? "Manga" : "",
      released: media.startDate?.year ? String(media.startDate.year) : "",
      chapters: media.chapters ?? null,
      averageScore: media.averageScore ?? null,
      popularity: media.popularity ?? null,
      trending: media.trending ?? null,
      anilistUrl: media.siteUrl || "",
    };
  });

  return {
    items,
    hasNextPage: Boolean(pageInfo.hasNextPage),
    total: pageInfo.total ?? 0,
  };
}

export async function getAniListMedia(id) {
  const numericId = Number.parseInt(String(id), 10);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;

  const query = `query($id:Int) {
    Media(id:$id,type:MANGA) {
      id title { english romaji native } coverImage { extraLarge large medium }
      description(asHtml:false) genres status countryOfOrigin format chapters averageScore popularity trending
      startDate { year } siteUrl staff(perPage:10) { edges { role node { name { full } } } }
    }
  }`;
  const root = await postAniList(query, { id: numericId });
  return root?.data?.Media || null;
}

export async function getAniListMediaByMalId(idMal) {
  const numericId = Number.parseInt(String(idMal), 10);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;
  const query = `query($idMal:Int) {
    Media(idMal:$idMal,type:MANGA) {
      id title { english romaji native } coverImage { extraLarge large medium }
      description(asHtml:false) genres status countryOfOrigin format chapters averageScore popularity trending
      startDate { year } siteUrl staff(perPage:10) { edges { role node { name { full } } } }
    }
  }`;
  const root = await postAniList(query, { idMal: numericId });
  return root?.data?.Media || null;
}

export async function fetchWeebCentral(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      ...WEEBCENTRAL_HEADERS,
      ...(options.headers || {}),
    },
  });
}

export function normalizeTitle(value) {
  return String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function titleMatchScore(first, second) {
  const a = normalizeTitle(first);
  const b = normalizeTitle(second);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.82;
  const aWords = new Set(a.split(" ").filter(Boolean));
  const bWords = new Set(b.split(" ").filter(Boolean));
  let common = 0;
  for (const w of aWords) if (bWords.has(w)) common++;
  return common / Math.max(aWords.size, bWords.size);
}

export function extractChapterTitle(inner) {
  const spanRegex = /<span([^>]*)>([^<]+)<\/span>/gi;
  let m;
  while ((m = spanRegex.exec(inner || "")) !== null) {
    const attrs = m[1] || "";
    if (/last_read_chapter/i.test(attrs)) continue;
    const text = cleanText(m[2]);
    if (!text || text.toLowerCase() === "last read") continue;
    return text;
  }
  const withoutTime = String(inner || "").replace(/<time[\s\S]*?<\/time>/gi, " ");
  return cleanText(withoutTime);
}

export function isPrivateOrReservedHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  // IPv4 literal check
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return true; // disallow raw IP literals in image proxy
  }
  // IPv6 literal check
  if (host.includes(":")) return true;
  return false;
}
