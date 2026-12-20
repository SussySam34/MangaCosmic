import {
  MAL_STATE_COOKIE,
  clearCookie,
  getMalConfig,
  parseCookies,
  saveMalSessionCookie,
  verifyPayload,
} from "./_mal.js";

function redirectWithCookies(location, cookies) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
  });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

export async function onRequestGet({ request, env }) {
  const cfg = getMalConfig(request, env);
  const url = new URL(request.url);
  const clearState = clearCookie(MAL_STATE_COOKIE, cfg.isSecure);

  if (!cfg.configured) {
    return redirectWithCookies(`${url.origin}/#/login?mal_error=not_configured`, [clearState]);
  }

  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return redirectWithCookies(
      `${url.origin}/#/login?mal_error=${encodeURIComponent(oauthError)}`,
      [clearState]
    );
  }

  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const cookies = parseCookies(request);
  const stateCookie = cookies.get(MAL_STATE_COOKIE) || "";
  const savedState = await verifyPayload(stateCookie, cfg.sessionSecret);

  if (
    !code ||
    !state ||
    !savedState ||
    savedState.state !== state ||
    Date.now() - Number(savedState.createdAt || 0) > 10 * 60 * 1000
  ) {
    return redirectWithCookies(`${url.origin}/#/login?mal_error=invalid_state`, [clearState]);
  }

  try {
    const tokenBody = new URLSearchParams({
      client_id: cfg.clientId,
      grant_type: "authorization_code",
      code,
      redirect_uri: cfg.redirectUri,
      code_verifier: savedState.codeVerifier,
    });
    if (cfg.clientSecret) tokenBody.set("client_secret", cfg.clientSecret);

    const tokenRes = await fetch(cfg.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenBody.toString(),
    });

    if (!tokenRes.ok) {
      return redirectWithCookies(`${url.origin}/#/login?mal_error=token_exchange_failed`, [clearState]);
    }

    const tokenData = await tokenRes.json();
    if (!tokenData?.access_token) {
      return redirectWithCookies(`${url.origin}/#/login?mal_error=missing_token`, [clearState]);
    }

    const userRes = await fetch(
      `${cfg.apiBase}/users/@me?fields=id,name,picture,joined_at`,
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: "application/json",
        },
      }
    );

    if (!userRes.ok) {
      return redirectWithCookies(`${url.origin}/#/login?mal_error=profile_fetch_failed`, [clearState]);
    }

    const me = await userRes.json();
    const session = {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || "",
      expiresAt: Date.now() + Number(tokenData.expires_in || 3600) * 1000,
      user: {
        id: me.id ?? null,
        name: String(me.name || ""),
        picture: String(me.picture || ""),
        joinedAt: String(me.joined_at || ""),
      },
    };

    const sessionCookie = await saveMalSessionCookie(session, cfg);
    return redirectWithCookies(`${url.origin}/#/profile?mal=connected`, [clearState, sessionCookie]);
  } catch {
    return redirectWithCookies(`${url.origin}/#/login?mal_error=callback_exception`, [clearState]);
  }
}
