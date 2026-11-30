import { it, expect } from "vitest";
import { ScryfallClient } from "../../src/import/scryfall";

// A failed proxy response must say why: the proxy's own `details` text reaches the user, not only "HTTP 502".
it("surfaces the lookup proxy's details on an HTTP 502 instead of a bare status", async () => {
  const fetcher = async () => new Response(
    JSON.stringify({ object: "error", code: "lookup_service_error", details: "The lookup service could not reach Scryfall. Retry remaining cards." }),
    { status: 502, headers: { "Content-Type": "application/json" } },
  );
  const client = new ScryfallClient(fetcher as typeof fetch, 0, { attempts: 1, sleep: async () => {} });
  await expect(client.checkLegalityBatch(["00000000-0000-0000-0000-000000000000"], new AbortController().signal))
    .rejects.toThrow("Scryfall lookup failed (HTTP 502). The lookup service could not reach Scryfall.");
});

it("keeps the plain status message when the response carries no details", async () => {
  const fetcher = async () => new Response("<html>bad gateway</html>", { status: 502, headers: { "Content-Type": "text/html" } });
  const client = new ScryfallClient(fetcher as typeof fetch, 0, { attempts: 1, sleep: async () => {} });
  await expect(client.checkLegalityBatch(["00000000-0000-0000-0000-000000000000"], new AbortController().signal))
    .rejects.toThrow(/^Scryfall lookup failed \(HTTP 502\)\.?$/);
});
