import { errorResponse, fetchWeebCentral, jsonResponse } from "./_shared.js";

export async function onRequestGet(context) {
  try {
    const id = (new URL(context.request.url).searchParams.get("id") || "").trim();
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return errorResponse("Invalid or missing chapter id", 400);
    }

    const url = `https://weebcentral.com/chapters/${encodeURIComponent(id)}/images?is_prev=False&current_page=1&reading_style=long_strip`;
    const res = await fetchWeebCentral(url);
    if (!res.ok) {
      return errorResponse("Unable to load chapter pages right now.", 502);
    }
    const html = await res.text();

    const images = [];
    const re = /<img[\s\S]*?src="([^"]+)"/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const src = m[1];
      if (src.startsWith("https://") || src.startsWith("http://")) {
        images.push(src);
      }
    }

    return jsonResponse({ chapterId: id, images }, 200, 600);
  } catch (err) {
    console.error("chapter error:", err);
    return errorResponse("Unable to load chapter pages right now.", 502);
  }
}
