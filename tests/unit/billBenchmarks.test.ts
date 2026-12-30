// Bill the Pony regression matrix. Oracle texts verified against Scryfall. Expected counts follow the official rulings:
// Exalted Sunborn doubles the token event; each Academy Manufactor replaces each Clue/Food/Treasure creation event with
// that many of each type (k copies: 3^(k-1) per type). No Food is consumed, no life is gained, no combat is simulated.
import {describe,expect,it} from 'vitest';
import {scenario,execute,targetKey} from '../../src/experimental/universal/engine';
import {emptyMana,type State,type Proof,type ObjectState} from '../../src/experimental/universal/model';
import {oracleCard} from '../upgradeCandidates';
// Oracle text of Ephemerate verified against Scryfall (instant, {W}).

const BILL = 'When Bill the Pony enters, create two Food tokens. (They\'re artifacts with "{2}, {T}, Sacrifice this token: You gain 3 life.")\nSacrifice a Food: Until end of turn, target creature you control assigns combat damage equal to its toughness rather than its power.';
const MANUFACTOR = 'If you would create a Clue, Food, or Treasure token, instead create one of each.';
const SUNBORN = 'Flying, lifelink\nIf one or more tokens would be created under your control, twice that many of those tokens are created instead.\nWarp {1}{W} (You may cast this card from your hand for its warp cost. Exile this creature at the beginning of the next end step, then you may cast it from exile on a later turn.)';
const bill = { ...oracleCard('Bill the Pony', '{3}{W}', 4, 'Legendary Creature — Horse', BILL, ['W']), power: '1', toughness: '4', layout: 'normal' } as const;
const manufactor = { ...oracleCard('Academy Manufactor', '{3}', 3, 'Artifact Creature — Assembly-Worker', MANUFACTOR, []), power: '1', toughness: '3', layout: 'normal' } as const;
const sunborn = { ...oracleCard('Exalted Sunborn', '{3}{W}{W}', 5, 'Creature — Angel Wizard', SUNBORN, ['W']), power: '4', toughness: '5', layout: 'normal' } as const;

const tokens = (st: State, name: string) => st.objects.filter((o: ObjectState) => o.token && o.zone === 'battlefield' && o.card.name === `${name} token`).length;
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

  // Same commander leaves and returns (Ephemerate blinks Bill: exile, then return under its owner's control), so only one
  // Bill is ever on the battlefield and the legend rule never applies. Its ETB resolves again on return.
  it('one commander, ETB, blink, ETB again with both effects: 8 Food, 8 Treasure, 8 Clue cumulatively', () => {
    const ephemerate = { ...oracleCard('Ephemerate', '{W}', 1, 'Instant', 'Exile target creature you control, then return it to the battlefield under its owner\'s control.\nRebound (If you cast this spell from your hand, exile it as it resolves. At the beginning of your next upkeep, you may cast this card from exile without paying its mana cost.)', ['W']), layout: 'normal' } as const;
    const s = scenario([
      { card: bill, zone: 'hand', id: 'bill' }, { card: ephemerate, zone: 'hand', id: 'eph' },
      { card: sunborn, zone: 'battlefield', id: 'sb' }, { card: manufactor, zone: 'battlefield', id: 'mf' },
    ], { mana: { ...emptyMana(), W: 2, C: 3 } });
    const first = verified(execute(s, cast('bill')));
    expect(first.length).toBeGreaterThan(0);
    expect(counts(first[0])).toEqual({ Food: 4, Treasure: 4, Clue: 4 });
    const t = first[0].terminal!;
    const billNow = t.objects.find((o: ObjectState) => o.instance === 'bill')!;
    const card = t.objects.find((o: ObjectState) => o.instance === 'eph')!.card;
    const blink = card.abilities.flatMap(a => a.effects).find(e => e.kind === 'blink')!;
    const key = targetKey({ id: `${card.key}:cast`, effects: card.abilities.flatMap(a => a.effects) } as Parameters<typeof targetKey>[0], blink);
    const second = verified(execute(t, { kind: 'cast', instance: 'eph', targets: { [key]: [{ instance: 'bill', incarnation: billNow.incarnation }] } } as never));
    expect(second.length).toBeGreaterThan(0);
    for (const p of second) {
      expect(counts(p)).toEqual({ Food: 8, Treasure: 8, Clue: 8 });
      expect(p.events.map(e => e.kind)).not.toContain('activate');
      expect(p.events.map(e => e.kind)).not.toContain('gain-life');
    }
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
