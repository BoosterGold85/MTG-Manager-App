// P0 controls: short-name self-reference is rewritten only in subject position of a legendary creature; Crew is
// potentially relevant to noncombat outcomes (type change, tapping cost), so a Crew vehicle's proof is not "complete".
import {describe,expect,it} from 'vitest';
import {compile} from '../../src/experimental/universal/compiler';
import {oracleCard} from '../upgradeCandidates';

const legend = (name: string, text: string, typeLine = 'Legendary Creature — Elf Artificer') =>
  ({ ...oracleCard(name, '{2}{G}', 3, typeLine, text, ['G']), power: '2', toughness: '2', layout: 'normal' } as never);

describe('short-name self-reference', () => {
  it('rewrites a legendary creature first name in subject position (positive control)', () => {
    const c = compile(legend('Elanor Gardner', 'When Elanor enters, create a Food token.'));
    expect(c.abilities.some(a => a.trigger?.event === 'enter')).toBe(true);
    expect(c.unsupported).toEqual([]);
  });
  it('does not rewrite a same-named reference to a different object (negative control)', () => {
    const c = compile(legend('Elanor Gardner', 'Whenever another creature named Elanor enters, you gain 1 life.'));
    expect(c.abilities.some(a => a.trigger?.event === 'enter')).toBe(false);
  });
  it('does not rewrite first words of non-legendary cards', () => {
    const c = compile(oracleCard('Elanor Common', '{2}', 2, 'Creature — Elf', 'When Elanor enters, you gain 1 life.', ['G']) as never);
    expect(c.abilities.some(a => a.trigger?.event === 'enter')).toBe(false);
  });
});

describe('Crew is potentially relevant to noncombat outcomes', () => {
  it('Crew is reported as deferred and is not combat-only (classified in the engine, asserted here by the disclosure)', async () => {
    const { scenario, execute } = await import('../../src/experimental/universal/engine');
    const { emptyMana } = await import('../../src/experimental/universal/model');
    const vehicle = { ...oracleCard('Crew Freighter', '{4}', 4, 'Artifact — Vehicle', 'Crew 2', []), power: '4', toughness: '4', layout: 'normal' } as never;
    const plain = { ...oracleCard('Plain Vehicle', '{4}', 4, 'Artifact — Vehicle', '', []), power: '4', toughness: '4', layout: 'normal' } as never;
    const withCrew = scenario([{ card: vehicle, zone: 'battlefield', id: 'v' }], { mana: { ...emptyMana(), C: 4 } });
    const noCrew = scenario([{ card: plain, zone: 'battlefield', id: 'p' }], { mana: { ...emptyMana(), C: 4 } });
    const a = execute(withCrew, { kind: 'cast', instance: 'v' }).filter(p => p.status === 'Verified');
    const b = execute(noCrew, { kind: 'cast', instance: 'p' }).filter(p => p.status === 'Verified');
    // Negative control: a vehicle with no Crew keeps a complete verification tier.
    for (const p of b) expect(p.verification).toBe('complete');
    // Positive control: the Crew ability is disclosed as potentially affecting the outcome.
    for (const p of a) expect(p.notSimulated!.some(d => d.line === 'Crew 2' && d.affectsClaim)).toBe(true);
  });
});
