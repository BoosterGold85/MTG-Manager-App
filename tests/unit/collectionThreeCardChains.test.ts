// Engine-verified three-card chains with positive and negative controls. Card text is public Oracle text.
import { describe, expect, it } from 'vitest';
import { oracleCard } from '../upgradeCandidates';
import { searchDeathConversion, searchTokenManaAmplification, type ChainCard, type ChainResult } from '../../src/experimental/collection/chains';

const PT: Record<string, [string, string]> = { barrier: ['0', '4'], manufactor: ['1', '3'], stark: ['2', '2'], sunborn: ['3', '3'] };
type Def = readonly [string, string, string, string, string];
const pool = (...defs: Def[]): ChainCard[] => defs.map(([name, cost, type, text, id]) => {
  const [power, toughness] = PT[id] ?? [undefined, undefined];
  return { name, oracleId: id, scryfallId: id + '-p', metadata: { ...oracleCard(name, cost, 0, type, text, []), layout: 'normal', ...(power !== undefined ? { power, toughness } : {}) } as never };
});

const BARRIER = ['Gleaming Barrier', '{2}', 'Artifact Creature — Wall', 'Defender\nWhen this creature dies, create a Treasure token.', 'barrier'] as const;
const IRONWORKS = ['Krark-Clan Ironworks', '{4}', 'Artifact', 'Sacrifice an artifact: Add {C}{C}.', 'ironworks'] as const;
const ALTAR = ["Ashnod's Altar", '{3}', 'Artifact', 'Sacrifice a creature: Add {C}{C}.', 'altar'] as const;
const MANUFACTOR = ['Academy Manufactor', '{3}', 'Artifact Creature — Assembly-Worker', 'If you would create a Clue, Food, or Treasure token, instead create one of each.', 'manufactor'] as const;
const SUNBORN = ['Exalted Sunborn', '{3}{W}', 'Creature — Angel Wizard', 'Flying, lifelink\nIf one or more tokens would be created under your control, twice that many of those tokens are created instead.', 'sunborn'] as const;
const STARK = ['Stark Industries Executive', '{R}', 'Creature — Human Advisor', '{2}, {T}: Create a Treasure token.', 'stark'] as const;
const FILLER = ['Plain Trinket', '{1}', 'Artifact', '', 'filler'] as const;

const death = (cards: ChainCard[]) => searchDeathConversion(cards, 200).results;
const tokenMana = (cards: ChainCard[]) => searchTokenManaAmplification(cards, 200).results;
const verified = (r: ChainResult[]): ChainResult[] => r.filter((x) => x.verdict === 'engine-verified');

describe('death-conversion family (Barrier dies into a Treasure; outlet sacrifices it; modifier changes it)', () => {
  it('positive: Barrier + Ironworks + Manufactor makes a Food and a Clue the two-card line does not', () => {
    const r = verified(death(pool(BARRIER, IRONWORKS, MANUFACTOR)));
    expect(r).toHaveLength(1);
    expect(r[0].contribution).toEqual(expect.arrayContaining(['+1 Food', '+1 Clue']));
  });
  it('negative control: removing the modifier leaves no chain', () => {
    expect(death(pool(BARRIER, IRONWORKS))).toHaveLength(0);
  });
  it('negative control: removing the source leaves no chain', () => {
    expect(death(pool(IRONWORKS, MANUFACTOR))).toHaveLength(0);
  });
  it('negative control: a third card that changes nothing is rejected as redundant', () => {
    const r = death(pool(BARRIER, IRONWORKS, FILLER));
    expect(r).toHaveLength(0);
  });
  it('same-card outlet (Ashnod\'s Altar) gives a separate, distinct verified line', () => {
    expect(verified(death(pool(BARRIER, ALTAR, MANUFACTOR)))).toHaveLength(1);
  });
});

describe('token-to-mana family (maker makes a Treasure; modifier changes it; outlet sacrifices each token)', () => {
  it('positive: Stark + Ironworks + Manufactor nets +4 mana per activation', () => {
    const r = verified(tokenMana(pool(STARK, IRONWORKS, MANUFACTOR)));
    expect(r).toHaveLength(1);
    expect(r[0].contribution).toEqual(['+4 mana']);
  });
  it('positive: Stark + Ironworks + Exalted Sunborn nets +2 mana (doubling)', () => {
    const r = verified(tokenMana(pool(STARK, IRONWORKS, SUNBORN)));
    expect(r[0].contribution).toEqual(['+2 mana']);
  });
  it('negative control: without the outlet the maker alone gives no mana gain', () => {
    expect(tokenMana(pool(STARK, MANUFACTOR))).toHaveLength(0);
  });
  it('negative control: without the maker there is nothing to sacrifice', () => {
    expect(tokenMana(pool(IRONWORKS, MANUFACTOR))).toHaveLength(0);
  });
  it('bounded: the line sacrifices at most four tokens, so the result is finite', () => {
    const r = verified(tokenMana(pool(STARK, IRONWORKS, MANUFACTOR)));
    expect(Object.keys(r[0].result.tokens)).toHaveLength(0); // all tokens consumed by the outlet
  });
});
