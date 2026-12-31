// Bounded three-card chain search. Indexed by mechanism role, then verified with the existing simulator.
// A triple is kept only if the third card changes the output compared with its two-card baseline. Chains are finite
// as enumerated; a repeatable chain is never called infinite here.
import type { CardMetadata } from '../../models/collection';
import { actions, execute, scenario } from '../universal/engine';
import { emptyMana, type ObjectState, type Proof, type State } from '../universal/model';

/** The fields of an engine action this module reads. */
type Act = { kind: string; instance?: string; sacrifice?: string; ability?: string };
export interface ChainCard { name: string; oracleId: string; scryfallId: string; metadata: CardMetadata }
export type Template = 'death-token-conversion' | 'token-mana-amplification';
export interface ChainResult {
  id: string;
  template: Template;
  roles: { role: 'source' | 'outlet' | 'modifier'; name: string; oracleId: string; scryfallId: string }[];
  baseline: { mana: number; tokens: Record<string, number> };
  result: { mana: number; tokens: Record<string, number> };
  contribution: string[];
  verdict: 'engine-verified' | 'rejected';
  reason: string;
}

const RESOURCES = ['Food', 'Treasure', 'Clue'] as const;
export const roleText = {
  deathToken: (t: string) => RESOURCES.filter((r) => new RegExp(`\\bdies, create (?:a|an|one|two) ${r}\\b`, 'i').test(t)),
  sacrificeToMana: (t: string) => /^Sacrifice (?:an?|one) (artifact|creature)\b[^:\n]*:\s*Add (?:\{[^}]+\})+\.?$/m.test(t) && /^Sacrifice (?:an?|one) (artifact|creature)\b/m.test(t),
  replacesOneOfEach: (t: string) => /would create [^.]*\b(Clue|Food|Treasure)\b[^.]*instead create one of each/i.test(t),
  doublesTokens: (t: string) => /\btokens?\b/i.test(t) && /twice that many/i.test(t),
};

const START_MANA = 70;
function summarise(st: State, startMana = 0): { mana: number; tokens: Record<string, number> } {
  const tokens: Record<string, number> = {};
  for (const o of st.objects as ObjectState[]) if (o.token && o.zone === 'battlefield') {
    const name = o.card.name.replace(/ token$/, '');
    tokens[name] = (tokens[name] ?? 0) + 1;
  }
  const mana = Object.values((st.mana as unknown as Record<string, number>) ?? {}).reduce((a, b) => a + b, 0) - startMana;
  return { mana, tokens };
}

/** Run one ordered line of play through the simulator and return the verified terminal summaries. */
function runLine(cards: CardMetadata[], ids: string[], sacrifice: string, outletId: string): { mana: number; tokens: Record<string, number> }[] {
  const s = scenario(cards.map((card, i) => ({ card, zone: 'battlefield' as const, id: ids[i] })) as never, { mana: emptyMana(), library: 4 } as never);
  const acts = actions(s).filter((a: Act) => a.kind === 'activate' && a.instance === outletId && a.sacrifice === sacrifice);
  return acts.flatMap((a) => execute(s, a as never).filter((p: Proof) => p.status === 'Verified' && p.terminal).map((p) => summarise(p.terminal!)));
}

/** Template 1: source dies into a token; an outlet sacrifices the source for mana; a modifier changes the token. */
export function searchDeathConversion(cards: ChainCard[], evaluationCap = 2000): { results: ChainResult[]; evaluated: number; truncated: boolean } {
  const sources = cards.filter((c) => roleText.deathToken(c.metadata.oracleText ?? '').length > 0 && /Artifact/.test(c.metadata.typeLine));
  const outlets = cards.filter((c) => roleText.sacrificeToMana(c.metadata.oracleText ?? ''));
  const modifiers = cards.filter((c) => roleText.replacesOneOfEach(c.metadata.oracleText ?? '') || roleText.doublesTokens(c.metadata.oracleText ?? ''));
  const results: ChainResult[] = [];
  let evaluated = 0;
  let truncated = false;
  for (const src of sources) for (const out of outlets) {
    if (out.oracleId === src.oracleId) continue;
    // Baseline: source and outlet only.
    const ids = ['src', 'out'];
    if (evaluated++ >= evaluationCap) { truncated = true; break; }
    const base = runLine([src.metadata, out.metadata], ids, 'src', 'out');
    if (!base.length) continue;
    for (const mod of modifiers) {
      if (mod.oracleId === src.oracleId || mod.oracleId === out.oracleId) continue;
      if (evaluated++ >= evaluationCap) { truncated = true; break; }
      const three = runLine([src.metadata, out.metadata, mod.metadata], ids.concat('mod'), 'src', 'out');
      if (!three.length) continue;
      const b = base[0];
      const t = three[0];
      const added = Object.keys(t.tokens).filter((k) => (t.tokens[k] ?? 0) > (b.tokens[k] ?? 0));
      const contribution = added.map((k) => `+${(t.tokens[k] ?? 0) - (b.tokens[k] ?? 0)} ${k}`);
      const verdict = added.length > 0 ? 'engine-verified' : 'rejected';
      results.push({
        id: `death-token-conversion|${src.oracleId}|${out.oracleId}|${mod.oracleId}`,
        template: 'death-token-conversion',
        roles: [
          { role: 'source', name: src.name, oracleId: src.oracleId, scryfallId: src.scryfallId },
          { role: 'outlet', name: out.name, oracleId: out.oracleId, scryfallId: out.scryfallId },
          { role: 'modifier', name: mod.name, oracleId: mod.oracleId, scryfallId: mod.scryfallId },
        ],
        baseline: b,
        result: t,
        contribution,
        verdict,
        reason: verdict === 'engine-verified' ? 'third card adds tokens the two-card line does not produce' : 'third card changes nothing: redundant',
      });
    }
    if (truncated) break;
  }
  return { results, evaluated, truncated };
}

/** Run an ordered line: each step takes the first verified proof whose action matches. Stops when no step applies. */
interface Step { match: (a: Act, st: State) => boolean; required: boolean }
function runSteps(s0: State, steps: Step[]): State | null {
  let st: State = s0;
  for (const step of steps) {
    const cur: State = st;
    let advanced: State | null = null;
    for (const a of actions(cur).filter((x: Act) => step.match(x, cur))) {
      const p = execute(cur, a as never).find((x: Proof) => x.status === 'Verified' && x.terminal);
      if (p) { advanced = p.terminal!; break; }
    }
    if (advanced) st = advanced;
    else if (step.required) return null;
    // An optional step with nothing left to do keeps the current state.
  }
  return st;
}

/** Template 2: a token maker's ability creates a Food, Treasure or Clue; a modifier changes the count; an outlet
 *  sacrifices each token for mana until none are left (bounded). Compared with the same line without the modifier. */
export function searchTokenManaAmplification(cards: ChainCard[], evaluationCap = 2000): { results: ChainResult[]; evaluated: number; truncated: boolean } {
  const makers = cards.filter((c) => /:\s*Create (?:a|an|one) (Food|Treasure|Clue)\b/m.test(c.metadata.oracleText ?? ''));
  // Only outlets the simulator can run. Gilded Goose is excluded: its Food-sacrifice mana ability is unresolved in the engine.
  const outlets = cards.filter((c) => /\bSacrifice (?:an?|one) (?:artifact)\b[^:\n]*:\s*Add/m.test(c.metadata.oracleText ?? ''));
  const modifiers = cards.filter((c) => roleText.replacesOneOfEach(c.metadata.oracleText ?? '') || roleText.doublesTokens(c.metadata.oracleText ?? ''));
  const results: ChainResult[] = [];
  let evaluated = 0;
  let truncated = false;
  const isToken = (a: Act, st: State) => st.objects.some((o: ObjectState) => o.instance === a.sacrifice && o.token);
  const makeAndSac = (cardsIn: ChainCard[]) => {
    const placements = cardsIn.map((c, i) => ({ card: c.metadata, zone: 'battlefield' as const, id: `c${i}` }));
    const s = scenario(placements as never, { mana: { ...emptyMana(), C: 20, G: 10, R: 10, B: 10, W: 10, U: 10 }, library: 6 } as never);
    const maker = 'c0';
    const outletId = 'c1';
    const steps: Step[] = [
      { required: true, match: (a) => a.kind === 'activate' && a.instance === maker && a.sacrifice === undefined && !!a.ability },
    ];
    // Sacrifice each token in turn, up to four times, through the outlet.
    for (let i = 0; i < 4; i++) steps.push({ required: false, match: (a, st) => a.kind === 'activate' && a.instance === outletId && a.sacrifice !== undefined && isToken(a, st) });
    const finalState = runSteps(s, steps);
    return finalState ? summarise(finalState, START_MANA) : null;
  };
  for (const maker of makers) for (const out of outlets) {
    if (out.oracleId === maker.oracleId) continue;
    if (evaluated++ >= evaluationCap) { truncated = true; break; }
    const base = makeAndSac([maker, out]);
    if (!base) continue;
    for (const mod of modifiers) {
      if (mod.oracleId === maker.oracleId || mod.oracleId === out.oracleId) continue;
      if (evaluated++ >= evaluationCap) { truncated = true; break; }
      const three = makeAndSac([maker, out, mod]);
      if (!three) continue;
      const mana = three.mana - base.mana;
      const tokens = Object.keys(three.tokens).filter((k) => (three.tokens[k] ?? 0) !== (base.tokens[k] ?? 0));
      const contribution = [...(mana !== 0 ? [`${mana >= 0 ? '+' : ''}${mana} mana`] : []), ...tokens.map((k) => `${(three.tokens[k] ?? 0) - (base.tokens[k] ?? 0) >= 0 ? '+' : ''}${(three.tokens[k] ?? 0) - (base.tokens[k] ?? 0)} ${k}`)];
      const verdict = mana !== 0 || tokens.length > 0 ? 'engine-verified' : 'rejected';
      results.push({
        id: `token-mana-amplification|${maker.oracleId}|${out.oracleId}|${mod.oracleId}`,
        template: 'token-mana-amplification',
        roles: [
          { role: 'source', name: maker.name, oracleId: maker.oracleId, scryfallId: maker.scryfallId },
          { role: 'outlet', name: out.name, oracleId: out.oracleId, scryfallId: out.scryfallId },
          { role: 'modifier', name: mod.name, oracleId: mod.oracleId, scryfallId: mod.scryfallId },
        ],
        baseline: base,
        result: three,
        contribution,
        verdict,
        reason: verdict === 'engine-verified' ? 'modifier changes the mana or tokens the two-card line makes' : 'modifier changes nothing: redundant',
      });
    }
    if (truncated) break;
  }
  return { results, evaluated, truncated };
}
