import { describe, expect, it } from 'vitest';
import { oracleCard } from '../upgradeCandidates';
import { buildGraph, isStrong, keyOf } from '../../src/intelligence/graph/graph';
import { discoverWebs } from '../../src/intelligence/graph/webs';
import { fingerprintDeck } from '../../src/intelligence/graph/fingerprint';
import type { CollectionState } from '../../src/models/collection';

// Synthetic fixtures only: no real collection data.
const food = oracleCard('Food Maker', '{2}', 2, 'Artifact', 'When this enters, create a Food token.', ['G']);
const feeder = oracleCard('Food Feeder', '{1}{G}', 2, 'Creature — Elf', 'Sacrifice a Food: You gain 3 life.', ['G']);
const food2 = oracleCard('Food Maker Two', '{3}', 3, 'Artifact', 'Create a Food token.', ['G']);
const tokenListener = oracleCard('Token Listener', '{1}{R}', 2, 'Creature — Goblin', 'Whenever you create a Treasure token, you gain 1 life.', ['R']);
const doubler = oracleCard('Doubler', '{3}{G}', 4, 'Enchantment', 'If one or more tokens would be created under your control, twice that many of those tokens are created instead.', ['G']);
const vanilla = oracleCard('Bear', '{1}{G}', 2, 'Creature — Bear', '', ['G']);

const cards = [food, food2, feeder, tokenListener, doubler, vanilla];

describe('collection intelligence graph (synthetic)', () => {
  it('links a Food producer to a Food consumer with a direction and evidence', () => {
    const g = buildGraph(cards);
    const e = g.edges.find((x) => x.type === 'resource-flow' && x.from === keyOf(food) && x.to === keyOf(feeder));
    expect(e).toBeDefined();
    expect(e!.evidence[0]).toMatch(/Food token/);
    expect(e!.evidence[1]).toMatch(/Sacrifice a Food/);
    expect(isStrong(e!)).toBe(true);
  });

  it('does not create a reversed resource-flow edge', () => {
    const g = buildGraph(cards);
    expect(g.edges.some((x) => x.type === 'resource-flow' && x.from === keyOf(feeder) && x.to === keyOf(food))).toBe(false);
  });

  it('links a multiplier to token makers and records it as a multiplication edge', () => {
    const g = buildGraph(cards);
    expect(g.edges.some((x) => x.type === 'multiplication' && x.from === keyOf(doubler) && x.to === keyOf(food))).toBe(true);
  });

  it('keeps a card with no mechanics isolated and reports it', () => {
    const g = buildGraph(cards);
    const r = discoverWebs(g);
    expect(r.unconnected).toBeGreaterThanOrEqual(1);
    expect(g.edges.some((x) => x.from === keyOf(vanilla) || x.to === keyOf(vanilla))).toBe(false);
  });

  it('forms a family web from strong edges only, and a web needs at least three members', () => {
    const g = buildGraph(cards);
    const r = discoverWebs(g);
    const foodWeb = r.webs.find((w) => w.family === 'food');
    expect(foodWeb).toBeDefined();
    expect(foodWeb!.members).toContain(keyOf(food));
    expect(foodWeb!.members).toContain(keyOf(feeder));
    expect(foodWeb!.members).toContain(keyOf(food2));
    expect(foodWeb!.members).not.toContain(keyOf(vanilla));
  });

  it('fingerprints a deck from its own cards and reports an unused Food output', () => {
    const g = buildGraph(cards);
    const metadata: Record<string, typeof food> = {};
    const entries = cards.map((c, i) => {
      metadata[`sc-${i}`] = { ...c, scryfallId: `sc-${i}` } as typeof food;
      return { id: `e${i}`, board: 'main', quantity: 1, name: c.name, cardIdentity: keyOf(c), scryfallId: `sc-${i}` };
    });
    const state = { schemaVersion: 1, revision: 1, items: [], metadata, nameMatches: {}, unresolved: [], decks: [] } as unknown as CollectionState;
    const deck = { id: 'd1', name: 'Synthetic', format: 'commander', commanders: [{ scryfallId: 'sc-0', name: food.name, colorIdentity: ['G'], cardIdentity: keyOf(food), entryId: 'c' }], assignments: [], entries, importIssues: [], source: 'synthetic', createdAt: '', modifiedAt: '' } as unknown as import('../../src/models/deck').Deck;
    const fp = fingerprintDeck(g, state, deck, discoverWebs(g));
    expect(fp.cards.length).toBe(cards.length);
    expect(fp.resources.Food).toBeDefined();
    expect(fp.resources.Food.producers.length).toBeGreaterThan(0);
    expect(fp.limitations.length).toBeGreaterThan(0);
  });
});
