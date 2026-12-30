// Partial mechanical support: an otherwise supported card enters the simulation; its combat-damage ability is
// disclosed as not simulated, and no combat damage, life gain, or Food/Treasure consumption is ever generated for it.
// Bill the Pony text verified against Scryfall (ltr #3, {3}{W}, 1/4, colour identity W, Commander legal).
import {describe,expect,it} from 'vitest';
import {compile} from '../../src/experimental/universal/compiler';
import type {CardMetadata} from '../../src/models/collection';
import type {Color} from '../../src/models/card';
import type {Event,Proof,State,ObjectState} from '../../src/experimental/universal/model';
import {scenario,execute} from '../../src/experimental/universal/engine';
import {emptyMana} from '../../src/experimental/universal/model';
import {oracleCard} from '../upgradeCandidates';

const cast = (instance: string) => ({ kind: 'cast' as const, instance });
const creature = (name: string, cost: string, mv: number, text: string, colors: Color[] = ['W'], power = '1', toughness = '4'): CardMetadata =>
  ({ ...oracleCard(name, cost, mv, 'Legendary Creature — Horse', text, colors), power, toughness, layout: 'normal' } as CardMetadata);
const BILL_TEXT = 'When Bill the Pony enters, create two Food tokens. (They\'re artifacts with "{2}, {T}, Sacrifice this token: You gain 3 life.")\nSacrifice a Food: Until end of turn, target creature you control assigns combat damage equal to its toughness rather than its power.';
const bill = creature('Bill the Pony', '{3}{W}', 4, BILL_TEXT);
const COMBAT_LINE = 'Sacrifice a Food: Until end of turn, target creature you control assigns combat damage equal to its toughness rather than its power.';
const verified = (results: Proof[]) => results.filter(p => p.status === 'Verified');
const kinds = (p: Proof) => p.events.map((e: Event) => e.kind);
const onBattlefield = (st: State | undefined, instance: string) => st!.objects.find((o: ObjectState) => o.instance === instance)!;

describe('Bill the Pony regression fixture (Scryfall-verified text)', () => {
  it('compiles with no unsupported lines; the combat line is deferred and disclosed', () => {
    const c = compile(bill);
    expect(c.unsupported).toEqual([]);
    expect(c.deferred).toEqual([COMBAT_LINE]);
    expect(c.abilities.map(a => a.trigger?.event)).toContain('enter');
    expect(JSON.stringify(c.abilities)).toContain('artifact-tokens');
  });

  it('enters the battlefield and creates two Food tokens, with the combat ability disclosed as not simulated', () => {
    const s = scenario([{ card: bill, zone: 'hand', id: 'bill' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    const results = verified(execute(s, cast('bill')));
    expect(results.length).toBeGreaterThan(0);
    for (const p of results) {
      expect(onBattlefield(p.terminal, 'bill').zone).toBe('battlefield');
      expect(p.terminal!.objects.filter((o: ObjectState) => o.token).length).toBe(2);
      expect(p.notSimulated).toEqual([expect.objectContaining({ card: 'Bill the Pony', line: COMBAT_LINE, affectsClaim: false })]);
      expect(p.verification).toBe('limited');
    }
  });

  it('generates no combat damage, life gain, or Food consumption for the unsupported ability', () => {
    const s = scenario([{ card: bill, zone: 'hand', id: 'bill' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    for (const p of verified(execute(s, cast('bill')))) {
      const k = kinds(p);
      expect(k).not.toContain('damage');
      expect(k).not.toContain('gain-life');
      expect(k).not.toContain('activate');
      expect(k).not.toContain('die');
    }
  });
});

describe('Generalised partial support (not a Bill-specific exception)', () => {
  it('a combat-damage life-gain trigger is disclosed, never simulated as life gain', () => {
    const chef = creature('Strike Chef', '{2}{W}', 3, 'When Strike Chef enters, create a Clue token.\nWhenever Strike Chef deals combat damage to a player, you gain 2 life.', ['W'], '2', '2');
    const s = scenario([{ card: chef, zone: 'hand', id: 'chef' }], { mana: { ...emptyMana(), W: 1, C: 2 } });
    const results = verified(execute(s, cast('chef')));
    expect(results.length).toBeGreaterThan(0);
    for (const p of results) {
      expect(kinds(p)).not.toContain('gain-life');
      expect(p.terminal!.objects.some((o: ObjectState) => o.token && o.card.name === 'Clue token')).toBe(true);
      expect(p.notSimulated!.map(x => x.line)).toContain('Whenever SELF deals combat damage to a player, you gain 2 life.');
    }
  });

  it('a non-combat unsupported ability still blocks entry (the exception is narrow)', () => {
    const blocked = creature('Dice Pony', '{3}{W}', 4, 'When Dice Pony enters, create two Food tokens.\nWhenever you roll a die, celebrate.', ['W']);
    expect(compile(blocked).unsupported).toEqual(['Whenever you roll a die, celebrate.']);
    const s = scenario([{ card: blocked, zone: 'hand', id: 'dice' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    expect(verified(execute(s, cast('dice')))).toEqual([]);
  });

  it('negative controls: noncombat damage, granted combat triggers and P/T lines are never deferred', () => {
    const lines = [
      '{1}{R}, Sacrifice SELF: It deals damage equal to the combat damage it was dealt this turn to any target.',
      'Equipped creature gets +2/+0 and has "Whenever SELF deals combat damage to a player, draw a card."',
      'Whenever SELF deals non-combat damage to a player, draw a card.',
    ];
    for (const line of lines) {
      const c = compile(creature('Control Card', '{2}', 2, line, ['R']));
      expect(c.deferred).not.toContain(line);
      expect(c.unsupported).toContain(line);
    }
  });

  it('negative control: a shared Food/Treasure tag with no interaction produces no chain event', () => {
    const treasureDraw = oracleCard('Treasure Scribe', '{1}{U}', 2, 'Creature — Human', 'Sacrifice a Treasure: Draw a card.', ['U']);
    const s = scenario([{ card: bill, zone: 'hand', id: 'bill' }, { card: { ...treasureDraw, power: '1', toughness: '1', layout: 'normal' } as CardMetadata, zone: 'battlefield', id: 'scribe' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    for (const p of verified(execute(s, cast('bill')))) {
      expect(kinds(p)).not.toContain('draw');
      expect(kinds(p)).not.toContain('activate');
    }
  });
});
