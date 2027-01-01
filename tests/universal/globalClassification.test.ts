// Global Oracle classification run. Reuses the existing mechanical lattice (src/intelligence/graph/lattice.ts) over
// every Oracle identity in a Scryfall oracle-cards bulk file. Public data only. Skipped unless the env vars are set:
//   UNIVERSAL_ORACLE_PATH=<oracle-cards .jsonl> UNIVERSAL_OUT=<output .json>
import { describe, it } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { latticeFor, coverage } from '../../src/intelligence/graph/lattice';
import type { CardMetadata } from '../../src/models/collection';

const SRC = process.env.UNIVERSAL_ORACLE_PATH;
const OUT = process.env.UNIVERSAL_OUT;

/** Maps a Scryfall Oracle record onto the CardMetadata shape the existing classifier reads. Public fields only. */
export function toMetadata(c: any): CardMetadata {
  const faces = Array.isArray(c.card_faces) ? c.card_faces : [];
  const oracleText = c.oracle_text ?? faces.map((f: any) => f.oracle_text ?? '').filter(Boolean).join('\n');
  return {
    id: c.oracle_id,
    scryfallId: c.id,
    oracleId: c.oracle_id,
    name: c.name,
    imageUrl: '',
    setCode: c.set ?? '',
    manaCost: c.mana_cost,
    manaValue: c.cmc ?? 0,
    colorIdentity: c.color_identity ?? [],
    colors: c.colors,
    typeLine: c.type_line ?? '',
    rarity: c.rarity,
    oracleText,
    keywords: c.keywords ?? [],
    legalities: c.legalities,
    layout: c.layout,
    power: c.power,
    toughness: c.toughness,
    cardFaces: faces.length
      ? faces.map((f: any) => ({ name: f.name, oracleText: f.oracle_text, typeLine: f.type_line, keywords: f.keywords, power: f.power, toughness: f.toughness }))
      : undefined,
  } as unknown as CardMetadata;
}

describe.skipIf(!SRC || !OUT || !existsSync(SRC ?? ''))('global Oracle classification (public data)', () => {
  it('classifies every Oracle identity with the existing lattice', { timeout: 1800000 }, () => {
    const rows = readFileSync(SRC!, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const seen = new Set<string>();
    const lattices = [];
    for (const c of rows) {
      if (!c.oracle_id || seen.has(c.oracle_id)) continue;
      seen.add(c.oracle_id);
      lattices.push(latticeFor(toMetadata(c)));
    }
    const cov = coverage(lattices);
    const perCard = lattices.map((l) => ({
      oracleId: l.oracleId,
      name: l.name,
      dimensions: l.dimensions,
      concepts: l.concepts,
      atoms: l.atoms.length,
      classifications: l.atoms.map((a) => ({ kind: a.kind, confidence: a.classifications.map((c) => c.confidence), rules: a.classifications.map((c) => c.rule) })),
    }));
    writeFileSync(OUT!, JSON.stringify({ identities: lattices.length, coverage: cov, cards: perCard }));
  });
});
