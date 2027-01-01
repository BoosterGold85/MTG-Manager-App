import { describe, expect, it } from 'vitest';
import { buildAround } from '../../src/experimental/collection/buildAround';
import type { CollectionState } from '../../src/models/collection';

const ALANIA = 'Whenever you cast a spell, if it\'s the first instant spell, the first sorcery spell, or the first Otter spell other than Alania you\'ve cast this turn, you may have target opponent draw a card. If you do, copy that spell. You may choose new targets for the copy.';
const RESONATOR = '{2}, {T}: Copy target triggered ability you control. You may choose new targets for the copy.';

function state(defs: { id: string; name: string; type: string; text: string; ci: string[]; pt?: [string, string]; owned?: number; unassigned?: number }[]): CollectionState {
  const metadata: Record<string, unknown> = {};
  const items: unknown[] = [];
  for (const d of defs) {
    metadata[`${d.id}-p`] = { scryfallId: `${d.id}-p`, oracleId: d.id, name: d.name, typeLine: d.type, oracleText: d.text, colorIdentity: d.ci, manaCost: '{1}', manaValue: 1, legalities: { commander: 'legal' }, setCode: 'tst', collectorNumber: '1', ...(d.pt ? { power: d.pt[0], toughness: d.pt[1] } : {}) };
    const owned = d.owned ?? 1;
    items.push({ id: `i-${d.id}`, scryfallId: `${d.id}-p`, setCode: 'tst', collectorNumber: '1', finish: 'nonfoil', language: 'en', condition: 'NM', binderName: 'b', binderType: 'binder', quantityOwned: owned, quantityAssigned: owned - (d.unassigned ?? owned), quantityUnassigned: d.unassigned ?? owned, sourceRows: [] });
  }
  return { schemaVersion: 1, revision: 1, items, metadata, nameMatches: {}, unresolved: [], lastImport: null } as unknown as CollectionState;
}

const alania = { id: 'alania', name: 'Alania, Divergent Storm', type: 'Legendary Creature — Otter Wizard', text: ALANIA, ci: ['U', 'R'], pt: ['3', '3'] as [string, string] };
const resonator = { id: 'resonator', name: 'Strionic Resonator', type: 'Artifact', text: RESONATOR, ci: [] as string[] };
const bolt = { id: 'bolt', name: 'Lightning Strike', type: 'Instant', text: 'Lightning Strike deals 3 damage to any target.', ci: ['R'] };
const vanilla = { id: 'bear', name: 'Grizzly Bears', type: 'Creature — Bear', text: '', ci: ['G'], pt: ['2', '2'] as [string, string] };
const sol = { id: 'sol', name: 'Sol Ring', type: 'Artifact', text: '{T}: Add {C}{C}.', ci: [] as string[] };

describe('Build Around: indirect creative regression (Alania and Strionic Resonator)', () => {
  it('positive: Strionic Resonator is an indirect complement to Alania, with its bound and a rules-reasoned label', () => {
    const plan = buildAround(state([alania, resonator, bolt]), { kind: 'card', id: 'alania' });
    const link = plan!.complements.find((c) => c.name === 'Strionic Resonator');
    expect(link).toBeDefined();
    expect(link!.relation).toBe('indirect');
    expect(link!.evidence).toBe('rules-reasoned');
    expect(link!.relationText).toMatch(/copies Alania, Divergent Storm's triggered abilities/);
    expect(link!.relationText).toMatch(/another spell copy/);
    expect(link!.limitation).toMatch(/at most once per untap/);
  });

  it('Peter Parker\'s Camera copies activated or triggered abilities and is limited by counters', () => {
    const camera = { id: 'camera', name: "Peter Parker's Camera", type: 'Artifact', text: 'This artifact enters with three film counters on it.\n{2}, {T}, Remove a film counter from this artifact: Copy target activated or triggered ability you control. You may choose new targets for the copy.', ci: [] as string[] };
    const plan = buildAround(state([alania, camera]), { kind: 'card', id: 'alania' });
    const link = plan!.complements.find((c) => c.name === "Peter Parker's Camera");
    expect(link?.relation).toBe('indirect');
    expect(link?.limitation).toMatch(/finite per game/);
  });

  it('modal trigger: Gandalf\'s bulleted modes are read as part of the trigger, so Resonator can copy him', () => {
    const gandalf = { id: 'gandalf', name: 'Gandalf the Grey', type: 'Legendary Creature — Avatar Wizard', text: "Whenever you cast an instant or sorcery spell, choose one that hasn't been chosen —\n• You may tap or untap target permanent.\n• Gandalf deals 3 damage to each opponent.\n• Copy target instant or sorcery spell you control. You may choose new targets for the copy.\n• Put Gandalf on top of its owner's library.", ci: ['U', 'R'], pt: ['3', '3'] as [string, string] };
    const plan = buildAround(state([gandalf, resonator]), { kind: 'card', id: 'resonator' });
    expect(plan!.complements.map((c) => c.name)).toContain('Gandalf the Grey');
  });

  it('seed from the other side gives the same indirect link (symmetry)', () => {
    const plan = buildAround(state([alania, resonator]), { kind: 'card', id: 'resonator' });
    expect(plan!.complements.map((c) => c.name)).toContain('Alania, Divergent Storm');
  });

  it('negative control: no triggered ability in the collection means no indirect link', () => {
    const plan = buildAround(state([resonator, vanilla, sol]), { kind: 'card', id: 'resonator' });
    expect(plan!.complements.filter((c) => c.relation === 'indirect')).toHaveLength(0);
    expect(plan!.identity).toMatch(/no verified mechanical hook/);
  });

  it('negative control: a trigger with no worthwhile effect is not a copy target', () => {
    const quiet = { id: 'quiet', name: 'Quiet Watcher', type: 'Creature — Bird', text: 'Whenever this creature attacks, it gets +0/+0 until end of turn.', ci: ['U'], pt: ['1', '1'] as [string, string] };
    const plan = buildAround(state([resonator, quiet]), { kind: 'card', id: 'resonator' });
    expect(plan!.complements.filter((c) => c.relation === 'indirect')).toHaveLength(0);
  });

  it('negative control: a copier does not link to another copier (no self-loop through two copiers)', () => {
    const resonator2 = { id: 'resonator2', name: 'Second Resonator', type: 'Artifact', text: RESONATOR, ci: [] as string[] };
    const plan = buildAround(state([resonator, resonator2]), { kind: 'card', id: 'resonator' });
    expect(plan!.complements.filter((c) => c.relation === 'indirect')).toHaveLength(0);
  });
});

describe('Build Around: commanders, skeleton and ownership', () => {
  it('lists only owned legendary creatures whose colours cover the seed, and skeleton stays inside the chosen commander', () => {
    const plan = buildAround(state([alania, resonator, bolt, vanilla, sol]), { kind: 'card', id: 'bolt' });
    expect(plan!.commanders.map((c) => c.name)).toEqual(['Alania, Divergent Storm']);
    expect(plan!.chosenCommander!.name).toBe('Alania, Divergent Storm');
    for (const s of plan!.skeleton) expect(['Grizzly Bears']).not.toContain(s.name);
  });

  it('never allocates or edits: copies not in a deck are reported, and the input state is not mutated', () => {
    const s = state([alania, resonator, bolt]);
    const before = JSON.stringify(s);
    const plan = buildAround(s, { kind: 'card', id: 'alania' });
    expect(JSON.stringify(s)).toBe(before);
    expect(plan!.seed.ownedUnassigned).toBe(1);
  });

  it('a seed whose only copy is in a deck still shows, with zero copies available', () => {
    const plan = buildAround(state([{ ...alania, owned: 1, unassigned: 0 } as never, resonator]), { kind: 'card', id: 'alania' });
    expect(plan!.seed.ownedUnassigned).toBe(0);
  });

  it('returns null for an unknown seed', () => {
    expect(buildAround(state([alania]), { kind: 'card', id: 'missing' })).toBeNull();
  });
});
