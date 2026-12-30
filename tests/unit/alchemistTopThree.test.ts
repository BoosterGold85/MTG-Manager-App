// Alchemist's top three collection-discovery candidates, run through the engine with negative controls.
// Oracle texts verified against Scryfall (see the sprint notes). Collection discovery only: none of these is a legal
// Bill the Pony upgrade by itself.
import {describe,expect,it} from 'vitest';
import {scenario,execute} from '../../src/experimental/universal/engine';
import {emptyMana,type ObjectState,type Proof} from '../../src/experimental/universal/model';
import {oracleCard} from '../upgradeCandidates';

const cast = (instance: string, extra: object = {}) => ({ kind: 'cast' as const, instance, ...extra });
const verified = (r: Proof[]) => r.filter(p => p.status === 'Verified');
const tokens = (st: { objects: ObjectState[] }, name: string) => st.objects.filter(o => o.token && o.zone === 'battlefield' && o.card.name === `${name} token`).length;
const MANUFACTOR = 'If you would create a Clue, Food, or Treasure token, instead create one of each.';
const DRAGON = 'Flying\nWhen this creature enters, create two Treasure tokens. (They\'re artifacts with "{T}, Sacrifice this token: Add one mana of any color.")';
const DISPUTE = 'As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards and create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")';
const PLUNDERER = 'Whenever another creature you control dies, create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")';
const CROOK = 'When this creature dies, create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")';
const BILL = 'When Bill the Pony enters, create two Food tokens. (They\'re artifacts with "{2}, {T}, Sacrifice this token: You gain 3 life.")\nSacrifice a Food: Until end of turn, target creature you control assigns combat damage equal to its toughness rather than its power.';
const dragon = { ...oracleCard('Rapacious Dragon', '{4}{R}', 5, 'Creature — Dragon', DRAGON, ['R']), power: '4', toughness: '4', layout: 'normal' } as const;
const manufactor = { ...oracleCard('Academy Manufactor', '{3}', 3, 'Artifact Creature — Assembly-Worker', MANUFACTOR, []), power: '1', toughness: '3', layout: 'normal' } as const;
const dispute = oracleCard('Deadly Dispute', '{1}{B}', 2, 'Instant', DISPUTE, ['B']);
const plunderer = { ...oracleCard('Pitiless Plunderer', '{3}{B}', 4, 'Creature — Human Pirate', PLUNDERER, ['B']), power: '3', toughness: '3', layout: 'normal' } as const;
const crook = { ...oracleCard('Common Crook', '{1}{B}', 2, 'Creature — Human Rogue Villain', CROOK, ['B']), power: '2', toughness: '2', layout: 'normal' } as const;
const bill = { ...oracleCard('Bill the Pony', '{3}{W}', 4, 'Legendary Creature — Horse', BILL, ['W']), power: '1', toughness: '4', layout: 'normal' } as const;

describe('1. Rapacious Dragon + Academy Manufactor', () => {
  it('ETB two Treasure becomes two Treasure, two Food, two Clue', () => {
    const r = verified(execute(scenario([{ card: dragon, zone: 'hand', id: 'd' }, { card: manufactor, zone: 'battlefield', id: 'mf' }], { mana: { ...emptyMana(), R: 1, C: 4 } }), cast('d')));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect({ T: tokens(p.terminal!, 'Treasure'), F: tokens(p.terminal!, 'Food'), C: tokens(p.terminal!, 'Clue') }).toEqual({ T: 2, F: 2, C: 2 });
  });
  it('negative control: without Manufactor only two Treasure, no Food or Clue', () => {
    const r = verified(execute(scenario([{ card: dragon, zone: 'hand', id: 'd' }], { mana: { ...emptyMana(), R: 1, C: 4 } }), cast('d')));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect({ T: tokens(p.terminal!, 'Treasure'), F: tokens(p.terminal!, 'Food'), C: tokens(p.terminal!, 'Clue') }).toEqual({ T: 2, F: 0, C: 0 });
  });
});

describe('2. Deadly Dispute sacrificing a Food', () => {
  it('sacrifice a Food from Bill: Treasure is created, and the Food is the sacrificed artifact', () => {
    const s = scenario([{ card: bill, zone: 'hand', id: 'bill' }, { card: dispute, zone: 'hand', id: 'dispute' }], { mana: { ...emptyMana(), W: 1, C: 4, B: 1 }, library: 4 } as never);
    const afterBill = verified(execute(s, cast('bill')))[0];
    expect(afterBill).toBeDefined();
    const food = afterBill.terminal!.objects.find(o => o.token && o.card.name === 'Food token')!;
    const r = verified(execute(afterBill.terminal!, cast('dispute', { sacrifice: food.instance })));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) {
      expect(tokens(p.terminal!, 'Treasure')).toBe(1);
      expect(tokens(p.terminal!, 'Food')).toBe(1);
      expect(p.terminal!.objects.find(o => o.instance === food.instance)!.zone).toBe('graveyard');
    }
  });
  it('negative control: with no artifact or creature to sacrifice, the cast is not verified', () => {
    const s = scenario([{ card: dispute, zone: 'hand', id: 'dispute' }], { mana: { ...emptyMana(), B: 1, C: 1 }, library: 4 } as never);
    expect(verified(execute(s, cast('dispute')))).toEqual([]);
  });
});

describe('3. Pitiless Plunderer + Common Crook + Deadly Dispute', () => {
  it('sacrificing Crook fires Crook and Plunderer: three Treasure in total', () => {
    const s = scenario([
      { card: plunderer, zone: 'battlefield', id: 'pl' }, { card: crook, zone: 'battlefield', id: 'cr' },
      { card: dispute, zone: 'hand', id: 'dispute' },
    ], { mana: { ...emptyMana(), B: 1, C: 1 }, library: 4 } as never);
    const r = verified(execute(s, cast('dispute', { sacrifice: 'cr' })));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(tokens(p.terminal!, 'Treasure')).toBe(3);
  });
  it('negative control: Plunderer does not trigger on its own death', () => {
    const s = scenario([
      { card: plunderer, zone: 'battlefield', id: 'pl' }, { card: crook, zone: 'battlefield', id: 'cr' },
      { card: dispute, zone: 'hand', id: 'dispute' },
    ], { mana: { ...emptyMana(), B: 1, C: 1 }, library: 4 } as never);
    const r = verified(execute(s, cast('dispute', { sacrifice: 'pl' })));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(tokens(p.terminal!, 'Treasure')).toBe(1); // Dispute only: Plunderer does not see its own death
  });
});
