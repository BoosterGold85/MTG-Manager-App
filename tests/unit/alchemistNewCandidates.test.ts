// Candidates that compile cleanly in the engine (Oracle text confirmed on Scryfall). Negative controls included.
import {describe,expect,it} from 'vitest';
import {scenario,execute} from '../../src/experimental/universal/engine';
import {emptyMana,type ObjectState,type Proof,type State} from '../../src/experimental/universal/model';
import {oracleCard} from '../upgradeCandidates';

const cast = (instance: string, extra: object = {}) => ({ kind: 'cast' as const, instance, ...extra });
const verified = (r: Proof[]) => r.filter(p => p.status === 'Verified');
const tokens = (st: State, name: string) => st.objects.filter((o: ObjectState) => o.token && o.zone === 'battlefield' && o.card.name === `${name} token`).length;
const BILL = 'When Bill the Pony enters, create two Food tokens. (They\'re artifacts with "{2}, {T}, Sacrifice this token: You gain 3 life.")\nSacrifice a Food: Until end of turn, target creature you control assigns combat damage equal to its toughness rather than its power.';
const MANUFACTOR = 'If you would create a Clue, Food, or Treasure token, instead create one of each.';
const bill = { ...oracleCard('Bill the Pony', '{3}{W}', 4, 'Legendary Creature — Horse', BILL, ['W']), power: '1', toughness: '4', layout: 'normal' } as const;
const manufactor = (id: string) => ({ card: { ...oracleCard('Academy Manufactor', '{3}', 3, 'Artifact Creature — Assembly-Worker', MANUFACTOR, []), power: '1', toughness: '3', layout: 'normal' } as const, zone: 'battlefield' as const, id });
const ironworks = { ...oracleCard('Krark-Clan Ironworks', '{4}', 4, 'Artifact', 'Sacrifice an artifact: Add {C}{C}.', []), layout: 'normal' } as const;

describe('Krark-Clan Ironworks turns a sacrificed Food into mana', () => {
  it('sacrificing a Food from Bill adds two colourless mana', () => {
    const s = scenario([{ card: bill, zone: 'hand', id: 'bill' }, { card: ironworks, zone: 'battlefield', id: 'kc' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    const afterBill = verified(execute(s, cast('bill')))[0];
    expect(afterBill).toBeDefined();
    const food = afterBill.terminal!.objects.find((o: ObjectState) => o.token && o.zone === 'battlefield' && o.card.name === 'Food token')!;
    const t = afterBill.terminal!;
    const ability = t.objects.find((o: ObjectState) => o.instance === 'kc')!.card.abilities.find(a => a.cost?.sacrifice)!;
    expect(ability).toBeDefined();
    const r = verified(execute(t, { kind: 'activate', instance: 'kc', ability: ability.id, sacrifice: food.instance } as never));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) {
      expect(p.terminal!.objects.find((o: ObjectState) => o.instance === food.instance)!.zone).toBe('graveyard');
      expect(p.terminal!.mana!.C).toBe(t.mana!.C + 2);
    }
  });
});

// Engine arithmetic check only. Two copies are illegal in a singleton Commander deck; this is NOT deck evidence.
describe('Academy Manufactor, two copies (engine arithmetic only; illegal in Commander)', () => {
  it('Bill ETB with two Manufactors: 6 Food, 6 Treasure, 6 Clue', () => {
    const r = verified(execute(scenario([{ card: bill, zone: 'hand', id: 'bill' }, manufactor('m1'), manufactor('m2')], { mana: { ...emptyMana(), W: 1, C: 3 } }), cast('bill')));
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect({ F: tokens(p.terminal!, 'Food'), T: tokens(p.terminal!, 'Treasure'), C: tokens(p.terminal!, 'Clue') }).toEqual({ F: 6, T: 6, C: 6 });
  });
});
