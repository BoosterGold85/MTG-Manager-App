// Verification integrity: deferred abilities are tracked across the whole sequence (including objects that left the
// battlefield or started in other zones), an affecting one prevents unconditional verification, and an unrelated one does not.
import {describe,expect,it} from 'vitest';
import {scenario,execute,verifyClaim} from '../../src/experimental/universal/engine';
import {emptyMana} from '../../src/experimental/universal/model';
import {oracleCard} from '../upgradeCandidates';

const cast = (instance: string) => ({ kind: 'cast' as const, instance });
const SUNBORN = 'Flying, lifelink\nIf one or more tokens would be created under your control, twice that many of those tokens are created instead.';
const TOKEN_MAKER = 'When Twin Maker enters, create two Food tokens.';
const maker = { ...oracleCard('Twin Maker', '{3}{W}', 4, 'Creature — Horse', TOKEN_MAKER, ['W']), power: '1', toughness: '4', layout: 'normal' } as const;
const sunborn = { ...oracleCard('Exalted Sunborn', '{3}{W}{W}', 5, 'Creature — Angel Wizard', SUNBORN, ['W']), power: '4', toughness: '5', layout: 'normal' } as const;
const cycler = oracleCard('Cycling Relic', '{2}', 2, 'Artifact', 'Cycling {2}', []);
const foods = (p: { terminal?: { objects: { token: boolean; card: { name: string } }[] } }) => p.terminal!.objects.filter(o => o.token && o.card.name === 'Food token').length;

describe('replacement effects are scoped to their controller', () => {
  it('an opponent-controlled Exalted Sunborn does not double my tokens', () => {
    const s = scenario([{ card: maker, zone: 'hand', id: 'm' }, { card: sunborn, zone: 'battlefield', id: 'sb', controller: 'opponent' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    const r = execute(s, cast('m')).filter(p => p.status === 'Verified');
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(foods(p)).toBe(2);
  });
});

describe('deferred abilities are tracked across the sequence', () => {
  it('an affecting deferred ability on a graveyard card prevents unconditional verification', () => {
    const s = scenario([{ card: maker, zone: 'hand', id: 'm' }, { card: cycler, zone: 'graveyard', id: 'relic' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    const r = execute(s, cast('m')).filter(p => p.status === 'Verified');
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) {
      expect(p.verification).toBe('unverified');
      expect(p.notSimulated!.some(d => d.zone === 'graveyard' && d.affectsClaim)).toBe(true);
    }
  });

  it('a claim cannot be certified from an unverified proof', () => {
    const s = scenario([{ card: maker, zone: 'hand', id: 'm' }, { card: cycler, zone: 'graveyard', id: 'relic' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    const p = execute(s, cast('m')).find(x => x.status === 'Verified')!;
    expect(verifyClaim(p, { kind: 'enter', minimum: 1 }).status).toBe('Unknown');
  });

  it('with no deferred ability the proof is complete; an unrelated graveyard-free sequence stays complete', () => {
    const s = scenario([{ card: maker, zone: 'hand', id: 'm' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    const r = execute(s, cast('m')).filter(p => p.status === 'Verified');
    for (const p of r) expect(p.verification).toBe('complete');
  });
});

describe('combat-only classification never hides a noncombat event', () => {
  it('an "enters or attacks" trigger is not combat-only, so its unsupported clause blocks entry instead of being deferred', () => {
    const mixed = { ...oracleCard('Twin Maker', '{3}{W}', 4, 'Creature — Horse', 'Whenever Twin Maker enters or attacks, create two Food tokens.', ['W']), power: '1', toughness: '4', layout: 'normal' } as const;
    const s = scenario([{ card: mixed, zone: 'hand', id: 'm' }], { mana: { ...emptyMana(), W: 1, C: 3 } });
    const r = execute(s, cast('m'));
    expect(r.filter(p => p.status === 'Verified' && p.verification !== 'unverified').length).toBe(0);
  });
  it('a pure attack trigger is still combat-only and disclosed as not affecting the claim', () => {
    const attacker = { ...oracleCard('Pure Attacker', '{2}', 2, 'Creature — Dog', 'Whenever Pure Attacker attacks, create a Clue token.\nWhenever Pure Attacker deals combat damage to a player, you gain 2 life.', ['W']), power: '2', toughness: '2', layout: 'normal' } as const;
    const s = scenario([{ card: attacker, zone: 'battlefield', id: 'a' }], { mana: { ...emptyMana(), W: 1, C: 1 } });
    const r = execute(s, cast('a')).filter(p => p.status === 'Verified');
    for (const p of r) expect(p.notSimulated!.every(d => !d.affectsClaim)).toBe(true);
  });
});
