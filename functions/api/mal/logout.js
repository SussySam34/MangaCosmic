import { jsonResponse } from "../_shared.js";
import {
  MAL_SESSION_COOKIE,
  MAL_STATE_COOKIE,
  clearCookie,
  getMalConfig,
} from "./_mal.js";

export async function onRequestPost({ request, env }) {
  const cfg = getMalConfig(request, env);
  const headers = new Headers(jsonResponse({ ok: true }, 200, 0).headers);
  headers.append("Set-Cookie", clearCookie(MAL_SESSION_COOKIE, cfg.isSecure));
  headers.append("Set-Cookie", clearCookie(MAL_STATE_COOKIE, cfg.isSecure));
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}
