// Experimental preview worker. Separate from the production worker (worker/index.ts): its own name, its own config
// (wrangler.preview.jsonc), no routes, no data bindings. Every request needs the preview password (fails closed
// if the secret is missing). Static assets come from the brew-lab build; the collection stays in the visitor's browser.
import {handleScryfall, LOOKUP_PREFIX} from "./scryfall";

interface Env {
  ASSETS: {fetch(request: Request): Promise<Response>};
  PREVIEW_PASSWORD?: string;
}

const USER = "preview";

function timingSafeEqual(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function authorized(request: Request, password: string) {
  const header = request.headers.get("Authorization") ?? "";
  if (!header.startsWith("Basic ")) return false;
  let decoded = "";
  try {
    decoded = atob(header.slice(6));
  } catch {
    return false;
  }
  const i = decoded.indexOf(":");
  if (i < 0) return false;
  return timingSafeEqual(decoded.slice(0, i), USER) && timingSafeEqual(decoded.slice(i + 1), password);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!env.PREVIEW_PASSWORD) {
      return new Response("Preview is locked: the preview password is not configured.", {status: 503, headers: {"Cache-Control": "no-store"}});
    }
    if (!authorized(request, env.PREVIEW_PASSWORD)) {
      return new Response("Authentication required.", {
        status: 401,
        headers: {"WWW-Authenticate": 'Basic realm="MTG Manager experimental preview", charset="UTF-8"', "Cache-Control": "no-store"},
      });
    }
    const path = new URL(request.url).pathname;
    if (path === LOOKUP_PREFIX || path.startsWith(`${LOOKUP_PREFIX}/`)) return handleScryfall(request);
    if (path.startsWith("/api/")) {
      return new Response(JSON.stringify({object: "error", details: "Unknown API endpoint."}), {status: 404, headers: {"Content-Type": "application/json", "Cache-Control": "no-store"}});
    }
    return env.ASSETS.fetch(request);
  },
};
