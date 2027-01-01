import { describe, expect, it } from 'vitest';
import { latticeFor, coverage, CONCEPT_PARENTS, DIMENSIONS } from '../../src/intelligence/graph/lattice';
import type { CardMetadata } from '../../src/models/collection';

const card = (id: string, name: string, typeLine: string, oracleText: string, ci: string[] = []) =>
  ({ scryfallId: id + '-p', oracleId: id, name, typeLine, oracleText, colorIdentity: ci, manaCost: '{1}', manaValue: 1, legalities: { commander: 'legal' }, setCode: 'tst', collectorNumber: '1' }) as unknown as CardMetadata;

const BILL = card('bill', 'Bill the Pony', 'Legendary Creature — Horse', 'When Bill the Pony enters, create two Food tokens.\nSacrifice a Food: Target creature gets +1/+1 until end of turn.', ['W']);
const ALANIA = card('alania', 'Alania, Divergent Storm', 'Legendary Creature — Otter Wizard',
  "Whenever you cast a spell, if it's the first instant spell, the first sorcery spell, or the first Otter spell other than Alania you've cast this turn, you may have target opponent draw a card. If you do, copy that spell. You may choose new targets for the copy.", ['U', 'R']);
const RESONATOR = card('resonator', 'Strionic Resonator', 'Artifact', '{2}, {T}: Copy target triggered ability you control. You may choose new targets for the copy.');
const PLAIN = card('bear', 'Grizzly Bears', 'Creature — Bear', '', ['G']);
const ODD = card('odd', 'Odd Thing', 'Creature — Odd', 'Whenever this creature blorps the gleeb, frobnicate the zorn.', ['G']);

describe('mechanical lattice: evidence and confidence', () => {
  it('Food creation and Food sacrifice are distinct classifications with evidence text', () => {
    const l = latticeFor(BILL);
    const produce = l.atoms.flatMap((a) => a.classifications).find((c) => c.rule === 'prod-food');
    const consume = l.atoms.flatMap((a) => a.classifications).find((c) => c.rule === 'cons-sac-food');
    expect(produce?.dimension).toBe('resource-production');
    expect(produce?.evidence).toMatch(/create two Food tokens/);
    expect(consume?.dimension).toBe('resource-consumption');
    expect(consume?.evidence).toMatch(/Sacrifice a Food/);
    expect(l.concepts).toEqual(expect.arrayContaining(['token:Food', 'token:artifact', 'consume:Food']));
  });

  it('structural token facts upgrade the Food creation to structural confidence', () => {
    const c = latticeFor(BILL).atoms.flatMap((a) => a.classifications).find((x) => x.rule === 'prod-food')!;
    expect(c.confidence).toBe('structural');
    expect(c.source).toBe('text');
  });

  it('Alania: cast trigger with a spell copy, classified as trigger and spell-copy', () => {
    const l = latticeFor(ALANIA);
    const dims = l.dimensions;
    expect(dims).toEqual(expect.arrayContaining(['trigger', 'spell-copy', 'opponent-interaction', 'dependency']));
    expect(l.atoms.flatMap((a) => a.classifications).some((c) => c.rule === 'copy-spell')).toBe(true);
  });

  it('Strionic Resonator: ability-copy, not spell-copy, and a repeatable tapped cost', () => {
    const l = latticeFor(RESONATOR);
    expect(l.dimensions).toEqual(expect.arrayContaining(['ability-copy', 'repeatability', 'activation-cost']));
    expect(l.dimensions).not.toContain('spell-copy');
  });

  it('negative control: a vanilla creature has no mechanical dimension and no unknown sentences', () => {
    const l = latticeFor(PLAIN);
    expect(l.dimensions).toEqual([]);
    expect(l.unknown).toEqual([]);
  });

  it('unexplained sentences are reported as unknown, never silently counted as understood', () => {
    const l = latticeFor(ODD);
    expect(l.unknown.length).toBeGreaterThan(0);
    expect(l.unknown[0]).toMatch(/blorps the gleeb/);
  });

  it('concept hierarchy: concept ancestors are included, and dimensions are reported separately', () => {
    const l = latticeFor(BILL);
    expect(l.dimensions).toContain('token-generation');
    expect(l.dimensions).toContain('resource-production');
    expect(l.concepts).toContain('token:artifact');
    for (const c of l.concepts) for (const p of CONCEPT_PARENTS[c] ?? []) if (CONCEPT_PARENTS[p]) expect(l.concepts).toContain(p);
  });

  it('dimensions are drawn only from the declared lattice', () => {
    for (const c of [BILL, ALANIA, RESONATOR, ODD]) for (const d of latticeFor(c).dimensions) expect(DIMENSIONS).toContain(d);
  });

  it('coverage reports explained share and keeps unknown atoms visible', () => {
    const cov = coverage([latticeFor(BILL), latticeFor(ODD)]);
    expect(cov.cards).toBe(2);
    expect(cov.unknownAtoms).toBeGreaterThan(0);
    expect(cov.explainedShare).toBeLessThan(1);
  });
});
