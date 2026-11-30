import { it, expect, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { handleScryfall } from "../../worker/scryfall";

// Regression guard for the Workers runtime (see docs/IMPORT-LOOKUP-FIX.md). Node accepts RequestInit values that the
// Workers runtime rejects at runtime, so these checks use the runtime's own rules, not Node's.
// The runtime accepts only "follow" or "manual" for `redirect`; "error" throws a TypeError in Workers.
const WORKERS_REDIRECT_VALUES = ["follow", "manual"];

it("the proxy's upstream fetch uses only redirect values the Workers runtime accepts", async () => {
  const seen: RequestInit[] = [];
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    seen.push(init ?? {});
    return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const request = new Request("https://app.example/api/scryfall/cards/collection", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifiers: [{ name: "Sol Ring" }] }),
  });
  await handleScryfall(request, fetcher);
  expect(seen).toHaveLength(1);
  expect(WORKERS_REDIRECT_VALUES).toContain(seen[0].redirect);
});

it("every redirect literal in the Worker source is a value the Workers runtime accepts", () => {
  const dir = new URL("../../worker/", import.meta.url);
  for (const file of readdirSync(dir).filter(name => name.endsWith(".ts"))) {
    const text = readFileSync(new URL(file, dir), "utf8");
    for (const match of text.matchAll(/redirect\s*:\s*["']([^"']+)["']/g)) {
      expect(WORKERS_REDIRECT_VALUES, `${file}: redirect "${match[1]}"`).toContain(match[1]);
    }
  }
});
