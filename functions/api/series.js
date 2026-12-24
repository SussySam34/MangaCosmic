import {
  aniListStatusLabel,
  cleanText,
  decodeHtmlEntities,
  errorResponse,
  extractChapterTitle,
  fetchWeebCentral,
  getAniListMedia,
  getAniListMediaByMalId,
  jsonResponse,
  titleMatchScore,
} from "./_shared.js";

function parseWeebCentralQuickSearch(html) {
  const items = [];
  const seen = new Set();
  const re = /<a\s+href="(?:https:\/\/weebcentral\.com)?\/series\/([^/"]+)\/([^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const inner = m[3];
    let title = cleanText(inner);
    if (!title) {
      const alt = inner.match(/<img[^>]+alt="([^"]+)"/i);
      if (alt) title = decodeHtmlEntities(alt[1]);
    }
    items.push({ id, slug: m[2], title });
  }
  return items;
}

async function findWeebCentralSeries(titleAliases) {
  let best = null;
  let bestScore = 0;
  for (const alias of titleAliases) {
    const body = new URLSearchParams({ text: alias });
    const res = await fetchWeebCentral("https://weebcentral.com/search/simple?location=main", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!res.ok) continue;
    const html = await res.text();
    const candidates = parseWeebCentralQuickSearch(html);
    for (const candidate of candidates) {
      const score = titleMatchScore(alias, candidate.title);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (bestScore >= 0.98) break;
  }
  return bestScore >= 0.65 ? best : null;
}

export async function onRequestGet(context) {
  try {
    const qs = new URL(context.request.url).searchParams;
    const rawId = (qs.get("id") || "").trim();
    const malId = rawId.match(/^mal-(\d+)$/i)?.[1] || "";
    const id = malId ? "" : rawId;
    let wcId = (qs.get("wcId") || "").trim();
    const wcOnly = qs.get("wcOnly") === "1";

    if (!wcOnly && ((!id || !/^\d+$/.test(id)) && !malId)) {
      return errorResponse("Invalid or missing id", 400);
    }

    let media = null;
    let aliases = [];
    if (wcOnly) {
      aliases = [...new Set(
        [qs.get("title"), qs.get("titleEnglish"), qs.get("titleRomaji"), qs.get("titleNative")]
          .map((v) => String(v || "").trim())
          .filter(Boolean)
      )];
    } else {
      media = malId ? await getAniListMediaByMalId(malId) : await getAniListMedia(id);
      if (!media) {
        return errorResponse("Manga not found on AniList", 404);
      }
      const titleObj = media.title || {};
      aliases = [...new Set([titleObj.english, titleObj.romaji, titleObj.native].filter(Boolean))];
    }

    const titleObj = media?.title || {};
    const title = titleObj.english || titleObj.romaji || titleObj.native || aliases[0] || "";
    const resolvedId = media?.id ? String(media.id) : id;

    let wcSlug = "";
    let chapterSourceAvailable = false;
    let wcDebugError = "";
    if (!wcId) {
      try {
        const match = await findWeebCentralSeries(aliases);
        if (match) {
          wcId = match.id;
          wcSlug = match.slug;
        }
      } catch (err) {
        console.warn("WeebCentral match failed:", err);
        wcDebugError = String(err?.message || err);
      }
    } else if (!/^[a-zA-Z0-9_-]+$/.test(wcId)) {
      wcId = "";
    } else {
      wcSlug = "series";
    }

    const chapters = [];
    if (wcId) {
      try {
        const cRes = await fetchWeebCentral(`https://weebcentral.com/series/${encodeURIComponent(wcId)}/full-chapter-list`);
        if (cRes.ok) {
          const cHtml = await cRes.text();
          const chRe = /<a\s[^>]*href="(?:https:\/\/weebcentral\.com)?\/chapters\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
          let cm;
          while ((cm = chRe.exec(cHtml)) !== null) {
            const chId = cm[1];
            const inner = cm[2];
            const chTitle = extractChapterTitle(inner) || "Chapter";
            const timeMatch = inner.match(/<time[^>]+datetime="([^"]+)"/i);
            chapters.push({
              id: chId,
              title: chTitle,
              date: timeMatch ? timeMatch[1] : "",
            });
          }
          chapterSourceAvailable = true;
        }
      } catch (err) {
        console.warn("Chapter list fetch failed:", err);
        chapters.length = 0;
      }
    }

    if (wcOnly) {
      return jsonResponse({
        id: resolvedId,
        slug: wcId || "series",
        weebcentralId: wcId,
        weebcentralSlug: wcSlug,
        chapterSourceAvailable,
        chapters,
        ...(wcDebugError ? { sourceError: wcDebugError } : {}),
      }, 200, 300);
    }

    const edges = Array.isArray(media.staff?.edges) ? media.staff.edges : [];
    const authors = [];
    for (const edge of edges) {
      const role = String(edge?.role || "");
      if (/story|art/i.test(role)) {
        const name = edge?.node?.name?.full || "";
        if (name && !authors.includes(name)) authors.push(name);
      }
    }

    const c = media.countryOfOrigin || "";
    const result = {
      id: resolvedId,
      slug: wcId,
      weebcentralId: wcId,
      weebcentralSlug: wcSlug,
      title,
      cover: media.coverImage?.extraLarge || media.coverImage?.large || media.coverImage?.medium || "",
      description: cleanText(media.description),
      authors,
      tags: Array.isArray(media.genres) ? media.genres.filter(Boolean) : [],
      status: aniListStatusLabel(media.status),
      type: c === "KR" ? "Manhwa" : c === "CN" ? "Manhua" : c === "JP" ? "Manga" : "",
      released: media.startDate?.year ? String(media.startDate.year) : "",
      aniListChapters: media.chapters ?? null,
      averageScore: media.averageScore ?? null,
      anilistUrl: media.siteUrl || "",
      chapterSourceAvailable,
      chapters,
    };

    return jsonResponse(result, 200, 300);
  } catch (err) {
    console.error("series error:", err);
    return errorResponse(`Unable to load series details right now: ${String(err?.message || err)}`, 502);
  }
}
