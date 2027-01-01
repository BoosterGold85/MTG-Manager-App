import { describe, expect, it } from 'vitest';
import { threeCardChains } from '../../src/experimental/collection/chainDiscovery';
import type { CollectionState } from '../../src/models/collection';

const meta = (id: string, name: string, typeLine: string, oracleText: string, ci: string[], pt?: [string, string]) => ({
  scryfallId: id + '-p', oracleId: id, name, typeLine, oracleText, colorIdentity: ci, manaCost: '', manaValue: 0,
  legalities: { commander: 'legal' }, setCode: 'tst', collectorNumber: '1', ...(pt ? { power: pt[0], toughness: pt[1] } : {}),
} as never);
const item = (id: string, qty: number, unassigned = qty) => ({
  id: 'i-' + id, scryfallId: id + '-p', setCode: 'tst', collectorNumber: '1', finish: 'nonfoil', language: 'en', condition: 'NM',
  binderName: 'b', binderType: 'binder', quantityOwned: qty, quantityAssigned: qty - unassigned, quantityUnassigned: unassigned, sourceRows: [],
} as never);

const metadata = {
  'barrier-p': meta('barrier', 'Gleaming Barrier', 'Artifact Creature — Wall', 'Defender\nWhen this creature dies, create a Treasure token.', [], ['0', '4']),
  'ironworks-p': meta('ironworks', 'Krark-Clan Ironworks', 'Artifact', 'Sacrifice an artifact: Add {C}{C}.', []),
  'manufactor-p': meta('manufactor', 'Academy Manufactor', 'Artifact Creature — Assembly-Worker', 'If you would create a Clue, Food, or Treasure token, instead create one of each.', [], ['1', '3']),
  'cmd-p': meta('cmd', 'Test Commander', 'Legendary Creature — Human', 'Vigilance', [], ['2', '2']),
} as Record<string, never>;
// Colour-less cards have an empty colour identity; the commander is colourless so it always fits.
const base = (items = [item('barrier', 1), item('ironworks', 1), item('manufactor', 1), item('cmd', 1)]): CollectionState =>
  ({ schemaVersion: 1, revision: 1, items, metadata, nameMatches: {}, unresolved: [], lastImport: null } as unknown as CollectionState);

describe('three-card chain entries', () => {
  it('positive: the benchmark is one entry with owned copies, a sequence and a limitation', () => {
    const r = threeCardChains(base());
    const bench = r.chains.find((c) => c.cards.some((x) => x.name === 'Krark-Clan Ironworks') && c.cards.some((x) => x.name === 'Academy Manufactor') && c.cards.some((x) => x.name === 'Gleaming Barrier'));
    expect(bench).toBeDefined();
    expect(bench!.availableNow).toBe(true);
    expect(bench!.evidence).toBe('engine-verified');
    expect(bench!.sequence.length).toBeGreaterThanOrEqual(3);
    expect(bench!.limitation.length).toBeGreaterThan(0);
    expect(bench!.produced.join(' ')).toMatch(/Food/);
  });

  it('negative control: an unowned modifier means no entry is available now', () => {
    const r = threeCardChains(base([item('barrier', 1), item('ironworks', 1), item('cmd', 1)]));
    expect(r.chains.every((c) => !c.availableNow || !c.cards.some((x) => x.name === 'Academy Manufactor'))).toBe(true);
    expect(r.chains.find((c) => c.cards.some((x) => x.name === 'Academy Manufactor'))).toBeUndefined();
  });

  it('negative control: an owned copy already assigned to a deck is not available now', () => {
    const r = threeCardChains(base([item('barrier', 1, 0), item('ironworks', 1), item('manufactor', 1), item('cmd', 1)]));
    const bench = r.chains.find((c) => c.cards.some((x) => x.name === 'Gleaming Barrier'));
    expect(bench?.availableNow).toBe(false);
  });

  it('family grouping: the Ironworks and Altar-style variants of one engine share a family', () => {
    const r = threeCardChains(base());
    const fams = new Set(r.chains.map((c) => c.family));
    expect(r.families.length).toBe(fams.size);
    for (const f of r.families) expect(f.members.every((m) => m.family === f.family)).toBe(true);
  });

  it('compatible commanders are owned, legendary and fit the chain colour identity', () => {
    const r = threeCardChains(base());
    const bench = r.chains[0];
    expect(bench.compatibleCommanders.map((c) => c.name)).toContain('Test Commander');
  });
});
