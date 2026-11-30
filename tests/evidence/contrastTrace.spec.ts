// Read-only Phase 1B investigation (Directive 008 §4). Not part of the default suite (lives outside tests/browser).
// Reproduces the screens behind the color-contrast failures and records, for each axe violation, the computed
// colour, ancestor opacity chain, effective background and active animations. Runs axe immediately and again
// after animations settle, several times, to test whether timing explains the varying failure counts.
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { seed } from "../browser/workspaceHelpers";
import { legacyFixture } from "../legacyFixture";

const OUT = process.env.TRACE_OUT || "trace-out";

type Node = { target: string; html: string; violation: string; ratio: string; fg: string; bg: string };

async function axeNodes(page: Page): Promise<Node[]> {
  const result = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  return result.violations.flatMap(v =>
    v.nodes.map(n => ({
      target: String(n.target[0]),
      html: n.html.slice(0, 140),
      violation: v.id,
      ratio: (n.any[0]?.data as { contrastRatio?: number } | undefined)?.contrastRatio?.toString() ?? "",
      fg: (n.any[0]?.data as { fgColor?: string } | undefined)?.fgColor ?? "",
      bg: (n.any[0]?.data as { bgColor?: string } | undefined)?.bgColor ?? "",
    })),
  );
}

async function inspect(page: Page, targets: string[]) {
  return page.evaluate((selectors: string[]) => {
    const effectiveBackground = (el: Element) => {
      let e: Element | null = el;
      while (e) {
        const bg = getComputedStyle(e).backgroundColor;
        if (bg && bg !== "rgba(0, 0, 0, 0)" && !/,\s*0\)$/.test(bg)) return { color: bg, from: `${e.tagName.toLowerCase()}.${String(e.className).split(" ")[0]}` };
        e = e.parentElement;
      }
      return null;
    };
    const opacityChain = (el: Element) => {
      let effective = 1;
      const chain: Array<{ tag: string; cls: string; opacity: number }> = [];
      let e: Element | null = el;
      while (e) {
        const opacity = parseFloat(getComputedStyle(e).opacity);
        if (opacity < 1) chain.push({ tag: e.tagName.toLowerCase(), cls: String(e.className).split(" ")[0], opacity });
        effective *= opacity;
        e = e.parentElement;
      }
      return { effective: Number(effective.toFixed(3)), chain };
    };
    return selectors.map(sel => {
      const el = document.querySelector(sel);
      if (!el) return { selector: sel, found: false };
      const cs = getComputedStyle(el);
      const anims = (el as Element & { getAnimations?: (o: object) => Animation[] }).getAnimations?.({ subtree: true }) ?? [];
      return {
        selector: sel,
        found: true,
        color: cs.color,
        effectiveBackground: effectiveBackground(el),
        opacity: opacityChain(el),
        filter: cs.filter,
        mixBlendMode: cs.mixBlendMode,
        activeAnimations: anims.length,
        animationNames: anims.map(a => (a as CSSAnimation).animationName ?? a.constructor.name).slice(0, 5),
        rect: el.getBoundingClientRect().toJSON(),
      };
    });
  }, targets);
}

async function settle(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => undefined))));
  await page.waitForTimeout(600);
}

// Each screen: prepare() seeds once; open() runs before every measurement (dialogs close on reload).
const screens: Array<[string, (page: Page) => Promise<void>, (page: Page) => Promise<void>]> = [
  ["deck-overview", async page => { const f = legacyFixture(); await seed(page, f.state, f.deck.name); }, async () => {}],
  ["deck-upgrades", async page => { const f = legacyFixture(); await seed(page, f.state, f.deck.name, "Upgrades"); }, async () => {}],
  ["upgrade-card-detail-dialog", async page => { const f = legacyFixture(); await seed(page, f.state, f.deck.name, "Upgrades"); },
    async page => {
      const panel = page.getByRole("region", { name: "Legacy Upgrades", exact: true });
      const f = legacyFixture();
      await panel.getByRole("button", { name: `View ${f.candidate.name} details`, exact: true }).first().click();
      await page.getByRole("dialog").waitFor();
    }],
  ["add-card-dialog", async page => { const f = legacyFixture(); await seed(page, f.state, f.deck.name, "Cards"); },
    async page => {
      await page.getByRole("button", { name: "Add Card", exact: true }).click();
      await page.getByRole("searchbox", { name: "Search owned cards" }).fill("Sol Ring");
    }],
  ["deck-import-dialog", async page => { await page.goto("/"); await page.locator(".card-tile").first().waitFor(); await page.getByRole("navigation").filter({ visible: true }).getByRole("button", { name: "Decks", exact: true }).click(); },
    async page => {
      await page.getByRole("button", { name: "Import Deck", exact: true }).click();
      await page.getByLabel("ManaBox deck file").setInputFiles({ name: "Graveyard.txt", mimeType: "text/plain", buffer: Buffer.from("Commander\n1 Meren of Clan Nel Toth (CMM) 346\n\nDeck\n1 Sol Ring\n2 Forest (M21) 272\n") });
      await page.getByRole("dialog").waitFor();
    }],
  ["collection-card-detail-dialog", async page => { await page.goto("/"); await page.locator(".card-tile").first().waitFor(); },
    async page => {
      await page.getByRole("button", { name: "View Sol Ring", exact: true }).first().click();
      await page.getByRole("dialog").waitFor();
    }],
];

for (const [name, prepare, open] of screens) {
  test(`trace ${name}`, async ({ page }, info) => {
    test.setTimeout(240000);
    mkdirSync(OUT, { recursive: true });
    const runs: Array<Record<string, unknown>> = [];
    for (let run = 1; run <= 3; run++) {
      if (run === 1) await prepare(page);
      else { await page.reload(); await page.waitForTimeout(800); }
      await open(page);
      // Phase A: axe as soon as the screen is visible (no waiting).
      const immediate = await axeNodes(page);
      const immediateTargets = [...new Set(immediate.map(n => n.target))];
      const immediateInspect = await inspect(page, immediateTargets.slice(0, 12));
      // Phase B: wait for animations to settle, then run axe again.
      await settle(page);
      const settled = await axeNodes(page);
      const settledTargets = [...new Set(settled.map(n => n.target))];
      const settledInspect = await inspect(page, settledTargets.slice(0, 12));
      if (run === 1) await page.screenshot({ path: `${OUT}/${name}-settled.png`, fullPage: false });
      runs.push({
        run,
        immediateViolatingNodes: immediate.length,
        settledViolatingNodes: settled.length,
        immediateTargets: immediateTargets.slice(0, 12),
        settledTargets: settledTargets.slice(0, 12),
        immediateSample: immediate.slice(0, 6),
        settledSample: settled.slice(0, 6),
        immediateInspect,
        settledInspect,
      });
      await page.reload();
    }
    writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ screen: name, runs }, null, 2));
    console.log(name, runs.map(r => `run${r.run}: immediate=${r.immediateViolatingNodes} settled=${r.settledViolatingNodes}`).join(" | "));
    void info;
  });
}
