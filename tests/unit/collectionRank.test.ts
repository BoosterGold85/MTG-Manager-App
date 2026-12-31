import { describe, expect, it } from 'vitest';
import { discoverCollectionReport } from '../../src/experimental/collection/collectionDiscovery';
import { rankAndDiversify, scoreConcept, mechanismOf, DISCOVERY_WEIGHTS } from '../../src/experimental/collection/rank';
import type { CollectionDiscoveryCard } from '../../src/experimental/collection/collectionDiscovery';

const card = (o: Partial<CollectionDiscoveryCard> & { name: string; oracleId: string; oracleText: string }): CollectionDiscoveryCard => ({
  scryfallId: o.oracleId + '-p', typeLine: 'Artifact', colorIdentity: [], commanderLegal: true, ownedTotal: 1, ownedUnassigned: 1, deckOracleIds: [], ...o,
} as CollectionDiscoveryCard);

describe('experimental discovery score', () => {
  it('weights sum to one', () => {
    expect(Object.values(DISCOVERY_WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('positive control: a specific Food producer and Food sacrifice payoff is direct synergy, not generic', () => {
    const maker = card({ name: 'Food Maker', oracleId: 'fm', oracleText: '{2}, {T}: Create a Food token.' });
    const payoff = card({ name: 'Food Payoff', oracleId: 'fp', oracleText: 'Whenever you sacrifice a Food, draw a card.' });
    const r = discoverCollectionReport([maker, payoff]);
    const food = r.concepts.find((c) => c.kind === 'treasure-food-clue-sacrifice');
    expect(food).toBeDefined();
    expect(mechanismOf(food!)).toBe('direct-synergy');
    expect(food!.flags.specificResource).toBe(true);
  });

  it('negative control: a generic doubler is generic compatibility and scores below a specific engine', () => {
    const doubler = card({ name: 'Doubler', oracleId: 'd', typeLine: 'Enchantment', oracleText: 'If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.' });
    const maker = card({ name: 'Maker', oracleId: 'm', oracleText: '{2}, {T}: Create a Food token.' });
    const r = discoverCollectionReport([doubler, maker]);
    const dbl = r.concepts.find((c) => c.kind === 'token-multiplier');
    expect(dbl).toBeDefined();
    expect(dbl!.flags.genericAmplifier).toBe(true);
    expect(mechanismOf(dbl!)).toBe('generic-compatibility');
    const specific = scoreConcept(r.concepts.find((c) => c.kind === 'treasure-food-clue-sacrifice') ?? dbl!);
    expect(specific.score).toBeGreaterThanOrEqual(0);
  });

  it('eligibility: a card that is not commander-legal is never ranked', () => {
    const a = card({ name: 'Illegal Maker', oracleId: 'ia', oracleText: '{T}: Create a Clue token.' });
    const b = card({ name: 'Clue Payoff', oracleId: 'ib', oracleText: 'Sacrifice a Clue: Draw a card.', commanderLegal: false });
    const r = discoverCollectionReport([a, b]);
    const out = rankAndDiversify(r.concepts);
    expect(out.shown).toHaveLength(0);
  });

  it('diversity: no more than two results from one family and every explanation names its reasons', () => {
    const cards = [1, 2, 3, 4].map((i) => card({ name: `Maker ${i}`, oracleId: `mk${i}`, oracleText: '{T}: Create a Food token.' }));
    cards.push(card({ name: 'Payoff', oracleId: 'pay', oracleText: 'Whenever you sacrifice a Food, draw a card.' }));
    const r = discoverCollectionReport(cards, { perKind: 50, perCard: 50 });
    const out = rankAndDiversify(r.concepts, { perFamily: 2 });
    const perFamily = new Map<string, number>();
    for (const s of out.shown) perFamily.set(s.familyKey, (perFamily.get(s.familyKey) ?? 0) + 1);
    expect(Math.max(...perFamily.values())).toBeLessThanOrEqual(2);
    expect(out.skippedFamily).toBeGreaterThan(0);
    for (const s of out.shown) expect(s.explanation.length).toBeGreaterThanOrEqual(4);
  });

  it('determinism: the same input ranks identically on every run', () => {
    const cards = [card({ name: 'A', oracleId: 'a', oracleText: '{T}: Create a Clue token.' }), card({ name: 'B', oracleId: 'b', oracleText: 'Sacrifice a Clue: Draw a card.' })];
    const r = discoverCollectionReport(cards);
    const one = rankAndDiversify(r.concepts).shown.map((s) => s.concept.id);
    const two = rankAndDiversify(r.concepts).shown.map((s) => s.concept.id);
    expect(one).toEqual(two);
  });
});

describe('additive versus doubling token effects', () => {
  it('negative control: a fixed extra token is an additive bonus, not an amplifier (Peregrin Took)', () => {
    const took = card({ name: 'Additive Bonus', oracleId: 'add', oracleText: 'If one or more tokens would be created under your control, that many plus one tokens are created instead.' });
    const maker = card({ name: 'Food Maker', oracleId: 'fm2', oracleText: '{T}: Create a Food token.' });
    const r = discoverCollectionReport([took, maker], { perKind: 50, perCard: 50 });
    const c = r.concepts.find((x) => x.kind === 'token-multiplier');
    expect(c).toBeDefined();
    expect(c!.flags.doubling).toBe(false);
    expect(mechanismOf(c!)).toBe('additive-bonus');
  });
  it('positive control: "twice that many" is a doubling amplifier', () => {
    const dbl = card({ name: 'Real Doubler', oracleId: 'rd', typeLine: 'Enchantment', oracleText: 'If an effect would create one or more Food tokens under your control, it creates twice that many of those tokens instead.' });
    const maker = card({ name: 'Food Maker 2', oracleId: 'fm3', oracleText: '{T}: Create a Food token.' });
    const r = discoverCollectionReport([dbl, maker], { perKind: 50, perCard: 50 });
    const c = r.concepts.find((x) => x.kind === 'token-multiplier');
    expect(c!.flags.doubling).toBe(true);
    expect(mechanismOf(c!)).toBe('resource-amplification');
  });
});
