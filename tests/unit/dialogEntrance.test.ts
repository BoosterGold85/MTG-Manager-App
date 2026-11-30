import { it, expect } from "vitest";
import { readFileSync } from "node:fs";

// The dialog entrance must move by transform only: opacity interpolation makes text partly transparent
// while axe and users read it (Phase 1B root cause, docs/PHASE1B-ROOT-CAUSE.md).
it("dialog-in animates transform only and keeps the 14 px rise", () => {
  const css = readFileSync(new URL("../../src/styles/app.css", import.meta.url), "utf8");
  const block = css.match(/@keyframes dialog-in\s*\{([\s\S]*?)\n\}/);
  expect(block, "dialog-in keyframes present").not.toBeNull();
  expect(block![1]).not.toMatch(/opacity/);
  expect(block![1]).toMatch(/translateY\(14px\)/);
  expect(block![1]).toMatch(/translateY\(0\)/);
});
