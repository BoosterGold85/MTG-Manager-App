// Three-card benchmark: Krark-Clan Ironworks + Gleaming Barrier + Academy Manufactor. Oracle texts from Scryfall.
// Each claim is an engine run with positive and negative controls. Nothing here is treated as infinite.
import { describe, expect, it } from 'vitest';
import { actions, execute, scenario } from '../../src/experimental/universal/engine';
import { emptyMana, type CardPlacement, type ObjectState, type Proof, type State } from '../../src/experimental/universal/model';
import { oracleCard } from '../upgradeCandidates';

const IRONWORKS = 'Sacrifice an artifact: Add {C}{C}.';
const BARRIER = 'Defender\nWhen this creature dies, create a Treasure token.';
const MANUFACTOR = 'If you would create a Clue, Food, or Treasure token, instead create one of each.';

const ironworks = { card: { ...oracleCard('Krark-Clan Ironworks', '{4}', 4, 'Artifact', IRONWORKS, []), layout: 'normal' } as const, zone: 'battlefield' as const, id: 'ironworks' };
const barrier = { card: { ...oracleCard('Gleaming Barrier', '{2}', 2, 'Artifact Creature — Wall', BARRIER, []), power: '0', toughness: '4', layout: 'normal' } as const, zone: 'battlefield' as const, id: 'barrier' };
const manufactor = { card: { ...oracleCard('Academy Manufactor', '{3}', 3, 'Artifact Creature — Assembly-Worker', MANUFACTOR, []), power: '1', toughness: '3', layout: 'normal' } as const, zone: 'battlefield' as const, id: 'manufactor' };

/** Sacrifice `target` to `outlet`'s mana ability, as the engine enumerates it. Returns every verified proof. */
function sacrificeFor(placements: CardPlacement[], outlet: string, target: string): Proof[] {
  const s = scenario(placements, { mana: emptyMana(), library: 4 } as never);
  const act = actions(s).filter((a: { kind: string; instance?: string; sacrifice?: string }) => a.kind === 'activate' && a.instance === outlet && a.sacrifice === target);
  return act.flatMap((a) => execute(s, a as never));
}
const tokenCount = (st: State, name: string) => st.objects.filter((o: ObjectState) => o.token && o.zone === 'battlefield' && o.card.name === `${name} token`).length;
const colourless = (st: State) => (st.mana as unknown as { C?: number }).C ?? 0;

describe('Ironworks sacrifices Gleaming Barrier (benchmark)', () => {
  it('positive: the Barrier is sacrificed for CC, then its death Treasure is replaced into Food, Clue and Treasure', () => {
    const proofs = sacrificeFor([ironworks, barrier, manufactor], 'ironworks', 'barrier');
    expect(proofs.length).toBeGreaterThan(0);
    const p = proofs[0];
    expect(colourless(p.terminal!)).toBeGreaterThanOrEqual(2);
    expect(tokenCount(p.terminal!, 'Food')).toBe(1);
    expect(tokenCount(p.terminal!, 'Clue')).toBe(1);
    expect(tokenCount(p.terminal!, 'Treasure')).toBe(1);
  });

  it('negative control: without Academy Manufactor the death yields only one Treasure', () => {
    const proofs = sacrificeFor([ironworks, barrier], 'ironworks', 'barrier');
    expect(proofs.length).toBeGreaterThan(0);
    expect(tokenCount(proofs[0].terminal!, 'Food')).toBe(0);
    expect(tokenCount(proofs[0].terminal!, 'Clue')).toBe(0);
    expect(tokenCount(proofs[0].terminal!, 'Treasure')).toBe(1);
  });

  it('negative control: without Ironworks there is no sacrifice-for-mana, and the Barrier is not consumed for mana', () => {
    const s = scenario([barrier, manufactor], { mana: emptyMana(), library: 4 } as never);
    const sacs = actions(s).filter((a: { kind: string; sacrifice?: string }) => a.kind === 'activate' && a.sacrifice === 'barrier');
    expect(sacs).toHaveLength(0);
  });

  it('negative control: without Gleaming Barrier, sacrificing another artifact gives CC and no tokens', () => {
    const proofs = sacrificeFor([ironworks, manufactor], 'ironworks', 'manufactor');
    expect(proofs.length).toBeGreaterThan(0);
    expect(colourless(proofs[0].terminal!)).toBe(2);
    expect(tokenCount(proofs[0].terminal!, 'Food') + tokenCount(proofs[0].terminal!, 'Clue') + tokenCount(proofs[0].terminal!, 'Treasure')).toBe(0);
  });
});
