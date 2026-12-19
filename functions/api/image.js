import { isPrivateOrReservedHost, securityHeaders } from "./_shared.js";

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_REDIRECTS = 3;

const ALLOWED_HOST_SUFFIXES = [
  "weebcentral.com",
  "compsci88.com",
  "hot.planeptune.us",
  "planeptune.us",
  "official.lowee.us",
  "lowee.us",
  "scans-hot.leanbox.us",
  "leanbox.us",
  "scans.lastation.us",
  "lastation.us",
  "s4.anilist.co",
  "anilist.co",
];

function isAllowedImageHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (isPrivateOrReservedHost(host)) return false;
  return ALLOWED_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

export async function onRequestGet(context) {
  try {
    const rawUrl = new URL(context.request.url).searchParams.get("url") || "";
    let currentUrl;
    try {
      currentUrl = new URL(rawUrl);
    } catch {
      return new Response("Invalid image URL", { status: 400, headers: securityHeaders() });
    }

    if (currentUrl.protocol !== "https:" && currentUrl.protocol !== "http:") {
      return new Response("Unsupported protocol", { status: 400, headers: securityHeaders() });
    }
    if (!isAllowedImageHost(currentUrl.hostname)) {
      return new Response("Image host not allowed", { status: 403, headers: securityHeaders() });
    }

    let upstream = null;
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      upstream = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Referer": "https://weebcentral.com/",
          "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        },
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get("Location");
        if (!location || i === MAX_REDIRECTS) {
          return new Response("Too many redirects", { status: 502, headers: securityHeaders() });
        }
        let nextUrl;
        try {
          nextUrl = new URL(location, currentUrl);
        } catch {
          return new Response("Invalid redirect target", { status: 502, headers: securityHeaders() });
        }
        if ((nextUrl.protocol !== "https:" && nextUrl.protocol !== "http:") || !isAllowedImageHost(nextUrl.hostname)) {
          return new Response("Redirect host not allowed", { status: 403, headers: securityHeaders() });
        }
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    if (!upstream || !upstream.ok) {
      return new Response("Upstream image unavailable", { status: upstream ? upstream.status : 502, headers: securityHeaders() });
    }

    const contentType = (upstream.headers.get("Content-Type") || "").toLowerCase();
    if (!contentType.startsWith("image/") || contentType.includes("svg")) {
      return new Response("Upstream response is not a supported image", { status: 415, headers: securityHeaders() });
    }

    const declaredLen = Number.parseInt(upstream.headers.get("Content-Length") || "0", 10);
    if (Number.isFinite(declaredLen) && declaredLen > MAX_IMAGE_BYTES) {
      return new Response("Image too large", { status: 413, headers: securityHeaders() });
    }

    const headers = {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
      ...securityHeaders(),
    };
    if (Number.isFinite(declaredLen) && declaredLen > 0) {
      headers["Content-Length"] = String(declaredLen);
    }

    return new Response(upstream.body, { status: 200, headers });
  } catch (err) {
    console.error("image proxy error:", err);
    return new Response("Unable to fetch image", { status: 502, headers: securityHeaders() });
  }
}
