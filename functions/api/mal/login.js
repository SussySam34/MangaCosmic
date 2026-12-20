import { errorResponse } from "../_shared.js";
import {
  MAL_STATE_COOKIE,
  buildCookie,
  getMalConfig,
  randomUrlSafe,
  signPayload,
} from "./_mal.js";

export async function onRequestGet({ request, env }) {
  const cfg = getMalConfig(request, env);
  if (!cfg.configured) {
    return errorResponse(
      "MyAnimeList OAuth is not configured on the server yet. Set MAL_CLIENT_ID and MAL_SESSION_SECRET (or MAL_CLIENT_SECRET) in Cloudflare Pages environment variables.",
      503
    );
  }

  // MAL API v2 uses PKCE "plain" (43-128 chars)
  const codeVerifier = randomUrlSafe(48); // 64 url-safe chars
  const state = randomUrlSafe(24);

  const stateToken = await signPayload(
    {
      state,
      codeVerifier,
      createdAt: Date.now(),
    },
    cfg.sessionSecret
  );

  const authParams = new URLSearchParams({
    response_type: "code",
    client_id: cfg.clientId,
    state,
    redirect_uri: cfg.redirectUri,
    code_challenge: codeVerifier,
    code_challenge_method: "plain",
  });

  const authUrl = `${cfg.authUrl}?${authParams.toString()}`;
  const authUrlObj = new URL(authUrl);
  const loginFrom = `${authUrlObj.pathname}${authUrlObj.search}`;
  const redirectTo = `https://myanimelist.net/login.php?from=${encodeURIComponent(loginFrom)}`;
  const stateCookie = buildCookie(MAL_STATE_COOKIE, stateToken, {
    maxAge: 600,
    isSecure: cfg.isSecure,
  });

  return new Response(null, {
    status: 302,
    headers: {
      Location: redirectTo,
      "Set-Cookie": stateCookie,
      "Cache-Control": "no-store",
    },
  });
}
