import { jsonResponse } from "../_shared.js";
import { ensureFreshSession, withSetCookie } from "./_mal.js";

export async function onRequestGet({ request, env }) {
  const { cfg, session, refreshedCookie } = await ensureFreshSession(request, env);
  if (!cfg.configured) {
    return jsonResponse({ configured: false, connected: false, user: null }, 200, 0);
  }
  if (!session) {
    return jsonResponse({ configured: true, connected: false, user: null }, 200, 0);
  }
  const resp = jsonResponse(
    {
      configured: true,
      connected: true,
      user: session.user || null,
    },
    200,
    0
  );
  return withSetCookie(resp, refreshedCookie);
}
