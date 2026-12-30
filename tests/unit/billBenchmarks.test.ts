// Bill the Pony regression matrix. Oracle texts verified against Scryfall. Expected counts follow the official rulings:
// Exalted Sunborn doubles the token event; each Academy Manufactor replaces each Clue/Food/Treasure creation event with
// that many of each type (k copies: 3^(k-1) per type). No Food is consumed, no life is gained, no combat is simulated.
import {describe,expect,it} from 'vitest';
import {scenario,execute} from '../../src/experimental/universal/engine';
import {emptyMana,type State,type Proof,type ObjectState} from '../../src/experimental/universal/model';
import {oracleCard} from '../upgradeCandidates';

const BILL = 'When Bill the Pony enters, create two Food tokens. (They\'re artifacts with "{2}, {T}, Sacrifice this token: You gain 3 life.")\nSacrifice a Food: Until end of turn, target creature you control assigns combat damage equal to its toughness rather than its power.';
const MANUFACTOR = 'If you would create a Clue, Food, or Treasure token, instead create one of each.';
const SUNBORN = 'Flying, lifelink\nIf one or more tokens would be created under your control, twice that many of those tokens are created instead.\nWarp {1}{W} (You may cast this card from your hand for its warp cost. Exile this creature at the beginning of the next end step, then you may cast it from exile on a later turn.)';
const bill = { ...oracleCard('Bill the Pony', '{3}{W}', 4, 'Legendary Creature — Horse', BILL, ['W']), power: '1', toughness: '4', layout: 'normal' } as const;
const manufactor = { ...oracleCard('Academy Manufactor', '{3}', 3, 'Artifact Creature — Assembly-Worker', MANUFACTOR, []), power: '1', toughness: '3', layout: 'normal' } as const;
const sunborn = { ...oracleCard('Exalted Sunborn', '{3}{W}{W}', 5, 'Creature — Angel Wizard', SUNBORN, ['W']), power: '4', toughness: '5', layout: 'normal' } as const;

const tokens = (st: State, name: string) => st.objects.filter((o: ObjectState) => o.token && o.card.name === `${name} token`).length;
const counts = (p: Proof) => ({ Food: tokens(p.terminal!, 'Food'), Treasure: tokens(p.terminal!, 'Treasure'), Clue: tokens(p.terminal!, 'Clue') });
const verified = (r: Proof[]) => r.filter(p => p.status === 'Verified');
const cast = (instance: string) => ({ kind: 'cast' as const, instance });
const castBill = (extra: { card: unknown; zone: 'battlefield' | 'hand'; id: string }[]) =>
  scenario([{ card: bill, zone: 'hand', id: 'bill' }, ...extra] as never, { mana: { ...emptyMana(), W: 1, C: 3 } });

const twinBody = { ...oracleCard('Twin Body', '{3}{W}', 4, 'Creature — Horse', BILL.replace('Bill the Pony', 'SELF'), ['W']), power: '1', toughness: '4', layout: 'normal' } as const;

describe('Bill the Pony benchmark matrix (rulings-derived expectations)', () => {
  it('CONTROL (not Bill): two non-legendary resolutions of the same ETB text with both effects: 8/8/8', () => {
    const s = scenario([
      { card: twinBody, zone: 'hand', id: 'b1' }, { card: twinBody, zone: 'hand', id: 'b2' },
      { card: sunborn, zone: 'battlefield', id: 'sb' }, { card: manufactor, zone: 'battlefield', id: 'mf' },
    ], { mana: { ...emptyMana(), W: 2, C: 6 } });
    const first = verified(execute(s, cast('b1')));
    expect(first.length).toBeGreaterThan(0);
    const second = verified(execute(first[0].terminal!, cast('b2')));
    expect(second.length).toBeGreaterThan(0);
    for (const p of second) expect(counts(p)).toEqual({ Food: 8, Treasure: 8, Clue: 8 });
  });

  it('Bill alone: 2 Food', () => {
    const r = verified(execute(castBill([]), cast('bill')));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(counts(p)).toEqual({ Food: 2, Treasure: 0, Clue: 0 });
  });

  it('Bill with Academy Manufactor: 2 Food, 2 Treasure, 2 Clue', () => {
    const r = verified(execute(castBill([{ card: manufactor, zone: 'battlefield', id: 'mf' }]), cast('bill')));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(counts(p)).toEqual({ Food: 2, Treasure: 2, Clue: 2 });
  });

  it('Bill with Exalted Sunborn: 4 Food', () => {
    const r = verified(execute(castBill([{ card: sunborn, zone: 'battlefield', id: 'sb' }]), cast('bill')));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(counts(p)).toEqual({ Food: 4, Treasure: 0, Clue: 0 });
  });

  it('Bill with both replacement effects: 4 Food, 4 Treasure, 4 Clue', () => {
    const r = verified(execute(castBill([{ card: sunborn, zone: 'battlefield', id: 'sb' }, { card: manufactor, zone: 'battlefield', id: 'mf' }]), cast('bill')));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(counts(p)).toEqual({ Food: 4, Treasure: 4, Clue: 4 });
  });

  // MISSING CAPABILITY: Bill the Pony is legendary. A second copy entering triggers the legend rule, which the engine
  // rejects ("Legend-rule choices are outside this prototype"). The expected 8/8/8 is therefore NOT asserted for Bill.
  it.skip('two Bill ETB resolutions with both effects: 8 Food, 8 Treasure, 8 Clue (blocked: legend-rule choice not modelled)', () => {
    const s = scenario([
      { card: bill, zone: 'hand', id: 'bill1' }, { card: bill, zone: 'hand', id: 'bill2' },
      { card: sunborn, zone: 'battlefield', id: 'sb' }, { card: manufactor, zone: 'battlefield', id: 'mf' },
    ], { mana: { ...emptyMana(), W: 2, C: 6 } });
    const first = verified(execute(s, cast('bill1')));
    expect(first.length).toBeGreaterThan(0);
    const second = verified(execute(first[0].terminal!, cast('bill2')));
    expect(second.length).toBeGreaterThan(0);
    for (const p of second) expect(counts(p)).toEqual({ Food: 8, Treasure: 8, Clue: 8 });
  });

  it('no Food consumed, no life gained, no combat damage, and the combat ability is disclosed as limited', () => {
    const r = verified(execute(castBill([{ card: sunborn, zone: 'battlefield', id: 'sb' }, { card: manufactor, zone: 'battlefield', id: 'mf' }]), cast('bill')));
    for (const p of r) {
      const kinds = p.events.map(e => e.kind);
      expect(kinds).not.toContain('activate');
      expect(kinds).not.toContain('gain-life');
      expect(kinds).not.toContain('damage');
      expect(p.verification).toBe('limited');
      expect(p.notSimulated!.every(d => !d.affectsClaim)).toBe(true);
    }
  });
});
