import { describe, expect, it } from 'vitest';
import { collectionDiscoveryCards, collectionDiscoveryInput, filterConcepts, collectionDiscoveryReport } from '../../src/experimental/collection/collectionInput';
import type { Concept } from '../../src/experimental/collection/collectionDiscovery';

const meta = (id: string, name: string, extra: object = {}) => ({ scryfallId: id, name, oracleId: `oid-${name}`, typeLine: 'Artifact', oracleText: '', colorIdentity: [], legalities: { commander: 'legal' }, ...extra }) as never;
const item = (id: string, owned: number, unassigned: number) => ({ id: `i-${id}`, scryfallId: id, quantityOwned: owned, quantityAssigned: owned - unassigned, quantityUnassigned: unassigned }) as never;

describe('collection discovery input adapter', () => {
  const state = {
    items: [item('a1', 2, 1), item('a2', 1, 1), item('b', 1, 0), item('basic', 5, 5), item('zero', 0, 0)],
    metadata: {
      a1: meta('a1', 'Food Maker', { oracleText: 'Create a Food token.' }),
      a2: meta('a2', 'Food Maker', { oracleText: 'Create a Food token.' }),
      b: meta('b', 'Food Payoff', { oracleText: 'Whenever you sacrifice a Food, gain 1 life.' }),
      basic: meta('basic', 'Plains', { typeLine: 'Basic Land — Plains' }),
      zero: meta('zero', 'Never Owned', {}),
    },
    decks: [],
  } as never;

  it('sums owned and unassigned copies per Oracle identity and excludes basics and unowned items', () => {
    const cards = collectionDiscoveryCards(state);
    const maker = cards.find((c) => c.name === 'Food Maker')!;
    expect(maker.ownedTotal).toBe(3);
    expect(maker.ownedUnassigned).toBe(2);
    expect(cards.some((c) => c.name === 'Plains')).toBe(false);
    expect(cards.some((c) => c.name === 'Never Owned')).toBe(false);
  });

  it('builds the report from the adapter without writing state', () => {
    const before = JSON.stringify(state);
    const r = collectionDiscoveryReport(state);
    expect(r.eligibleCards).toBeGreaterThan(0);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('filters by colour identity, theme, evidence, and card', () => {
    const c = (over: Partial<Concept>) => ({ id: 'x', kind: 'token-multiplier', text: '', participants: [{ name: 'A' }, { name: 'B' }], requiredColors: [], availableNow: true, alreadyInDeck: [], potentialCommanders: [], evidence: 'text-matched', limitation: '', ...over }) as never;
    const list = [c({ requiredColors: ['W'] }), c({ requiredColors: ['W', 'B'] }), c({ requiredColors: [], kind: 'blink-enter-engine', evidence: 'engine-verified-with-limitations' })];
    expect(filterConcepts(list, { colors: new Set(['W']) })).toHaveLength(2);
    expect(filterConcepts(list, { colors: new Set(['W', 'B']) })).toHaveLength(3);
    expect(filterConcepts(list, { colors: new Set(), kind: 'blink-enter-engine' })).toHaveLength(1);
    expect(filterConcepts(list, { colors: new Set(), evidence: 'engine-verified-with-limitations' })).toHaveLength(1);
    expect(filterConcepts(list, { colors: new Set(), cardName: 'A' })).toHaveLength(3);
  });

  it('incomplete metadata is excluded from discovery but listed in diagnostics, with owned quantities untouched', () => {
    const incomplete = {
      items: [item('zul', 2, 2)],
      metadata: { zul: { scryfallId: 'zul', name: 'Zulaport Cutthroat', typeLine: 'Creature — Human Rogue Ally', oracleText: 'Whenever a creature you control dies, each opponent loses 1 life.', colorIdentity: ['B'] } },
      decks: [],
    } as never;
    const before = JSON.stringify(incomplete);
    const input = collectionDiscoveryInput(incomplete);
    expect(input.excluded).toEqual([{ scryfallId: 'zul', name: 'Zulaport Cutthroat', ownedTotal: 2, reason: 'missing Oracle ID' }]);
    expect(input.cards.every((c) => !c.commanderLegal)).toBe(true);
    const report = collectionDiscoveryReport(incomplete);
    expect(report.concepts).toHaveLength(0);
    expect(JSON.stringify(incomplete)).toBe(before);
  });
});
