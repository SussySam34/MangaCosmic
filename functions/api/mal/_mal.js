const MAL_AUTH_URL = "https://myanimelist.net/v1/oauth2/authorize";
const MAL_TOKEN_URL = "https://myanimelist.net/v1/oauth2/token";
const MAL_API_BASE = "https://api.myanimelist.net/v2";

export const MAL_STATE_COOKIE = "mal_oauth_state";
export const MAL_SESSION_COOKIE = "mal_session";
export const MAL_HENTAI_GENRE_ID = 12;

const ALLOWED_STATUSES = new Set([
  "reading",
  "completed",
  "on_hold",
  "dropped",
  "plan_to_read",
]);

export function getMalConfig(request, env) {
  const url = new URL(request.url);
  const clientId = String(env?.MAL_CLIENT_ID || "").trim();
  const clientSecret = String(env?.MAL_CLIENT_SECRET || "").trim();
  const redirectUri = String(env?.MAL_REDIRECT_URI || `${url.origin}/api/mal/callback`).trim();
  const sessionSecret = String(env?.MAL_SESSION_SECRET || clientSecret || "").trim();
  const isSecure = url.protocol === "https:";
  return {
    clientId,
    clientSecret,
    redirectUri,
    sessionSecret,
    isSecure,
    configured: Boolean(clientId && sessionSecret),
    authUrl: MAL_AUTH_URL,
    tokenUrl: MAL_TOKEN_URL,
    apiBase: MAL_API_BASE,
  };
}

export function isValidStatus(status) {
  return ALLOWED_STATUSES.has(String(status || ""));
}

export function isHentaiEntry(node) {
  if (!node || !Array.isArray(node.genres)) return false;
  return node.genres.some((g) => {
    const id = Number(g?.id);
    const name = String(g?.name || "").trim().toLowerCase();
    return id === MAL_HENTAI_GENRE_ID || name === "hentai";
  });
}

export function parseCookies(request) {
  const header = request.headers.get("Cookie") || "";
  const map = new Map();
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map.set(key, val);
  }
  return map;
}

export function buildCookie(name, value, { maxAge = 0, isSecure = true } = {}) {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export function clearCookie(name, isSecure = true) {
  return buildCookie(name, "", { maxAge: 0, isSecure });
}

export function randomUrlSafe(byteLength = 48) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(str) {
  const padded = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function importHmacKey(secret) {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signPayload(payloadObj, secret) {
  const enc = new TextEncoder();
  const body = base64UrlEncode(enc.encode(JSON.stringify(payloadObj)));
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  const sig = base64UrlEncode(new Uint8Array(sigBuf));
  return `${body}.${sig}`;
}

export async function verifyPayload(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  try {
    const enc = new TextEncoder();
    const key = await importHmacKey(secret);
    const expectedBuf = await crypto.subtle.sign("HMAC", key, enc.encode(body));
    const expectedSig = base64UrlEncode(new Uint8Array(expectedBuf));
    if (!timingSafeEqual(sig, expectedSig)) return null;
    const json = new TextDecoder().decode(base64UrlDecode(body));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export async function readMalSession(request, env) {
  const cfg = getMalConfig(request, env);
  if (!cfg.configured) return null;
  const cookies = parseCookies(request);
  const raw = cookies.get(MAL_SESSION_COOKIE);
  if (!raw) return null;
  const session = await verifyPayload(raw, cfg.sessionSecret);
  if (!session || !session.accessToken) return null;
  return session;
}

export async function saveMalSessionCookie(session, cfg) {
  const signed = await signPayload(session, cfg.sessionSecret);
  // 30 days cookie max-age (MAL refresh tokens last ~1 month)
  return buildCookie(MAL_SESSION_COOKIE, signed, {
    maxAge: 60 * 60 * 24 * 30,
    isSecure: cfg.isSecure,
  });
}

export async function refreshMalToken(session, cfg) {
  if (!session?.refreshToken) return null;
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
  });
  if (cfg.clientSecret) body.set("client_secret", cfg.clientSecret);

  const res = await fetch(cfg.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.access_token) return null;

  return {
    ...session,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || session.refreshToken,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
}

export async function ensureFreshSession(request, env) {
  const cfg = getMalConfig(request, env);
  let session = await readMalSession(request, env);
  if (!session) return { cfg, session: null, refreshedCookie: null };

  const expiringSoon = !session.expiresAt || session.expiresAt - Date.now() < 5 * 60 * 1000;
  let refreshedCookie = null;
  if (expiringSoon && session.refreshToken) {
    const refreshed = await refreshMalToken(session, cfg);
    if (refreshed) {
      session = refreshed;
      refreshedCookie = await saveMalSessionCookie(session, cfg);
    }
  }
  return { cfg, session, refreshedCookie };
}

export async function malApiFetch(urlOrPath, session, cfg, options = {}) {
  const targetUrl = urlOrPath.startsWith("http")
    ? urlOrPath
    : `${cfg.apiBase}${urlOrPath}`;

  const doFetch = (token) =>
    fetch(targetUrl, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(options.headers || {}),
      },
    });

  let res = await doFetch(session.accessToken);
  let nextSession = session;
  let refreshedCookie = null;

  if (res.status === 401 && session.refreshToken) {
    const refreshed = await refreshMalToken(session, cfg);
    if (refreshed) {
      nextSession = refreshed;
      refreshedCookie = await saveMalSessionCookie(refreshed, cfg);
      res = await doFetch(refreshed.accessToken);
    }
  }

  return { res, session: nextSession, refreshedCookie };
}

export function withSetCookie(response, cookieValue) {
  if (!cookieValue) return response;
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", cookieValue);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
