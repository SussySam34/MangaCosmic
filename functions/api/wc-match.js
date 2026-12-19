import {
  cleanText,
  decodeHtmlEntities,
  errorResponse,
  fetchWeebCentral,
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

async function findWeebCentralMatch(item) {
  const aliases = [...new Set(
    [item?.titleEnglish, item?.titleRomaji, item?.title, item?.titleNative]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
  )].slice(0, 3);

  let best = null;
  let bestScore = 0;

  for (const alias of aliases) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const body = new URLSearchParams({ text: alias });
      const res = await fetchWeebCentral("https://weebcentral.com/search/simple?location=main", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        signal: controller.signal,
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
      if (bestScore >= 0.95) break;
    } catch {
      // ignore timeout/network error for this alias
    } finally {
      clearTimeout(timer);
    }
  }

  return bestScore >= 0.65 && best ? { wcId: best.id, wcSlug: best.slug } : null;
}

export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(() => null);
    const items = Array.isArray(body?.items) ? body.items.slice(0, 30) : [];
    if (!items.length) {
      return jsonResponse({ matched: {} }, 200, 300);
    }

    const entries = await Promise.all(
      items.map(async (item) => {
        const id = String(item?.id || "").trim();
        if (!id) return null;
        const match = await findWeebCentralMatch(item);
        return [id, match];
      })
    );

    const matched = {};
    for (const entry of entries) {
      if (entry && entry[1]) matched[entry[0]] = entry[1];
    }

    return jsonResponse({ matched }, 200, 3600);
  } catch (err) {
    console.error("wc-match error:", err);
    return errorResponse("WeebCentral match check failed.", 502);
  }
}
