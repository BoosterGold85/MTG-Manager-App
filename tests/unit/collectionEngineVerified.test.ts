// Engine verification of representative Collection Discovery concepts. Each claim is demonstrated by the existing
// simulator; a concept that needs an outlet names the outlet as part of the chain. Oracle texts verified on Scryfall.
import { describe, expect, it } from 'vitest';
import { scenario, execute } from '../../src/experimental/universal/engine';
import { emptyMana, type ObjectState, type Proof, type State } from '../../src/experimental/universal/model';
import { oracleCard } from '../upgradeCandidates';

const cast = (instance: string, extra: object = {}) => ({ kind: 'cast' as const, instance, ...extra });
const verified = (r: Proof[]) => r.filter((p) => p.status === 'Verified');
const battlefieldTokens = (st: State, name: string) => st.objects.filter((o: ObjectState) => o.token && o.zone === 'battlefield' && o.card.name === `${name} token`).length;

const MANUFACTOR = 'If you would create a Clue, Food, or Treasure token, instead create one of each.';
const BARRIER_TEXT = 'Defender\nWhen this creature dies, create a Treasure token.';
const DISPUTE_TEXT = 'As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards and create a Treasure token.';

const manufactor = { card: { ...oracleCard('Academy Manufactor', '{3}', 3, 'Artifact Creature — Assembly-Worker', MANUFACTOR, []), power: '1', toughness: '3', layout: 'normal' } as const, zone: 'battlefield' as const, id: 'mfr' };
const barrier = { card: { ...oracleCard('Gleaming Barrier', '{2}', 2, 'Artifact Creature — Wall', BARRIER_TEXT, []), power: '0', toughness: '4', layout: 'normal' } as const, zone: 'battlefield' as const, id: 'barrier' };
const dispute = oracleCard('Deadly Dispute', '{1}{B}', 2, 'Instant', DISPUTE_TEXT, ['B']);

describe('Gleaming Barrier (death Treasure) + Academy Manufactor, outlet: Deadly Dispute', () => {
  it('positive: Barrier dies, Manufactor replaces its Treasure into Treasure, Food and Clue', () => {
    const s = scenario([manufactor, barrier, { card: dispute, zone: 'hand', id: 'dispute' }], { mana: { ...emptyMana(), B: 1, C: 1 }, library: 4 } as never);
    const r = verified(execute(s, cast('dispute', { sacrifice: 'barrier' })));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) {
      // Barrier's Treasure is replaced into one of each (Treasure, Food, Clue). Dispute's own Treasure is replaced the
      // same way, so each type ends at two. Without Manufactor (next test) only the two Treasures remain.
      expect(battlefieldTokens(p.terminal!, 'Food')).toBe(2);
      expect(battlefieldTokens(p.terminal!, 'Clue')).toBe(2);
      expect(battlefieldTokens(p.terminal!, 'Treasure')).toBe(2);
    }
  });

  it('negative control: without Manufactor, Barrier makes one Treasure and no Food or Clue', () => {
    const s = scenario([barrier, { card: dispute, zone: 'hand', id: 'dispute' }], { mana: { ...emptyMana(), B: 1, C: 1 }, library: 4 } as never);
    const r = verified(execute(s, cast('dispute', { sacrifice: 'barrier' })));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) {
      expect(battlefieldTokens(p.terminal!, 'Food')).toBe(0);
      expect(battlefieldTokens(p.terminal!, 'Clue')).toBe(0);
      expect(battlefieldTokens(p.terminal!, 'Treasure')).toBe(2);
    }
  });

  it('negative control: Barrier alive (no outlet used) makes no tokens', () => {
    const s = scenario([manufactor, barrier], { mana: { ...emptyMana(), C: 1 }, library: 4 } as never);
    expect(verified(execute(s, cast('barrier' as never)))).toEqual([]);
    expect(s.objects.filter((o: ObjectState) => o.token)).toHaveLength(0);
  });
});
