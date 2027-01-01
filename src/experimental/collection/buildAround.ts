// Build Around: starting from one owned card, commander or discovered engine, propose a creative strategic identity,
// compatible owned commanders, complementary owned cards (direct and indirect), a preliminary skeleton and the
// evidence behind each link. Experimental and read-only: it never allocates copies, edits a deck or saves anything,
// and it never feeds scoring, Plan Fit, Brew Score or upgrade ranking.
import type { CollectionState } from '../../models/collection';
import { CONCEPT_TEXT, discoverCollectionReport, stripReminderText, type CollectionDiscoveryCard, type Concept } from './collectionDiscovery';
import { collectionDiscoveryInput } from './collectionInput';

export type BuildEvidence = 'text-matched' | 'engine-verified' | 'engine-verified-with-limitations' | 'rules-reasoned';

export const BUILD_EVIDENCE_TEXT: Record<BuildEvidence, string> = {
  'text-matched': 'Card text suggests this · not tested',
  'engine-verified': 'Tested in the game engine',
  'engine-verified-with-limitations': 'Tested in the game engine · some limits',
  'rules-reasoned': 'Reasoned from card text · not run in the engine',
};

export type SeedKind = 'card' | 'commander' | 'engine';

export interface Seed {
  kind: SeedKind;
  /** For card and commander seeds: one Oracle ID. For engine seeds: the concept id. */
  id: string;
}

export interface Complement {
  name: string;
  oracleId: string;
  scryfallId: string;
  colorIdentity: string[];
  ownedUnassigned: number;
  relation: 'direct' | 'indirect';
  /** What links this card to the seed, in plain words. */
  relationText: string;
  evidence: BuildEvidence;
  limitation: string;
  /** Colours the deck needs once this card and the seed are both played. */
  requiredColors: string[];
}

export interface CommanderOption {
  name: string;
  oracleId: string;
  scryfallId: string;
  colorIdentity: string[];
  ownedUnassigned: number;
  /** Number of complements whose required colours this commander covers. */
  fits: number;
}

export interface SkeletonSlot {
  category: 'engine' | 'ramp' | 'draw' | 'interaction' | 'payoff';
  name: string;
  scryfallId: string;
  ownedUnassigned: number;
}

export interface BuildAroundPlan {
  seed: { kind: SeedKind; name: string; colorIdentity: string[]; ownedUnassigned: number };
  identity: string;
  commanders: CommanderOption[];
  chosenCommander: CommanderOption | null;
  complements: Complement[];
  skeleton: SkeletonSlot[];
  skeletonTarget: number;
  winConditions: { name: string; text: string }[];
  alternatives: { identity: string; partner: string }[];
  limitations: string[];
}

export const SKELETON_TARGET = 24;

const isLegendaryCreature = (c: CollectionDiscoveryCard) => /\bLegendary\b/.test(c.typeLine) && /\bCreature\b/.test(c.typeLine);
const lines = (t: string) => stripReminderText(t).split('\n').map((l) => l.trim()).filter(Boolean);

/** Abilities that start a triggered ability (not a cast or activated ability). */
/** A triggered ability that does something worth copying: draws, copies, makes tokens, deals damage, drains or destroys. */
const PAYOFF = /\b(draws?|copy|copies|create|deals? \d+ damage|gains? \d+ life|loses? \d+ life|lose life|counter|destroy|exile|return)\b/i;
/** Trigger text including its modal bullets, so "choose one — • ... " counts as one ability. */
function triggerBlocks(t: string): string[] {
  const out: string[] = [];
  for (const l of lines(t)) {
    if (/^(Whenever|When|At the beginning of)\b/i.test(l)) out.push(l);
    else if (/^•/.test(l) && out.length) out[out.length - 1] += ' ' + l;
  }
  return out;
}
const hasPayoffTrigger = (t: string) => triggerBlocks(t).some((b) => PAYOFF.test(stripReminderText(b)));
/** "Copy target triggered ability you control" (Strionic Resonator's activated copy). */
const copiesTriggeredAbility = (t: string) => /\bcopy target (activated or triggered|triggered or activated|triggered) abilit(y|ies)\b/i.test(stripReminderText(t));
/** Copiers differ in cost: a tap (at most once per untap) or a limited supply of counters. */
const copierLimit = (t: string) =>
  /counter/i.test(stripReminderText(t))
    ? 'Limited by its counters: each copy spends one, so the supply is finite per game.'
    : 'One copy per activation; the activation taps the copier, so at most once per untap. Copies inherit chosen modes.';
/** A spell-copying effect, for example "copy that spell" or "copy target instant or sorcery spell". */
const copiesSpell = (t: string) => /\bcopy (that|target)\b[^.]*\bspell\b/i.test(stripReminderText(t)) || /\bcopy that spell\b/i.test(stripReminderText(t));

const SKELETON_RULES: { category: SkeletonSlot['category']; test: (t: string) => boolean; max: number }[] = [
  { category: 'ramp', test: (t) => /\{T\}: Add|Add \{[^}]+\}\{?|search your library for (a|up to one) basic land/i.test(stripReminderText(t)), max: 4 },
  { category: 'draw', test: (t) => /\bdraws? (a|an|two|three|\w+) cards?\b/i.test(stripReminderText(t)), max: 4 },
  { category: 'interaction', test: (t) => /\b(destroy|exile|counter) (target|that)\b|\bdeals? \d+ damage to (target|any)/i.test(stripReminderText(t)), max: 4 },
  { category: 'payoff', test: (t) => /each opponent|each other player|lose \d+ life|deals? \d+ damage to each opponent/i.test(stripReminderText(t)), max: 4 },
];

/** Copy-trigger relation: one side copies triggered abilities, the other has a triggered ability. Symmetric. */
const strengthOf = (t: string) => (copiesSpell(t) ? 2 : /draws? (a|an|two|three|\w+) cards?/i.test(stripReminderText(t)) ? 1 : 0);

function indirectRelation(a: CollectionDiscoveryCard, b: CollectionDiscoveryCard): { text: string; limitation: string; strength: number } | null {
  const aCopies = copiesTriggeredAbility(a.oracleText);
  const bCopies = copiesTriggeredAbility(b.oracleText);
  if (aCopies && hasPayoffTrigger(b.oracleText) && !bCopies) {
    const extra = copiesSpell(b.oracleText) ? ` ${b.name} copies spells from its trigger, so each copy adds another spell copy.` : '';
    return {
      text: `${a.name} copies ${b.name}'s triggered abilities.${extra}`,
      limitation: `${copierLimit(a.oracleText)} Rule citations are unverified.`,
      strength: strengthOf(b.oracleText),
    };
  }
  if (bCopies && hasPayoffTrigger(a.oracleText) && !aCopies) {
    const extra = copiesSpell(a.oracleText) ? ` ${a.name} copies spells from its trigger, so each copy adds another spell copy.` : '';
    return {
      text: `${b.name} copies ${a.name}'s triggered abilities.${extra}`,
      limitation: `${copierLimit(b.oracleText)} Rule citations are unverified.`,
      strength: strengthOf(a.oracleText),
    };
  }
  return null;
}

const union = (...sets: string[][]) => [...new Set(sets.flat())].sort((x, y) => 'WUBRG'.indexOf(x) - 'WUBRG'.indexOf(y));
const subset = (a: string[], b: string[]) => a.every((c) => b.includes(c));

function resolveCore(seed: Seed, cards: CollectionDiscoveryCard[], concepts: Concept[]): { core: CollectionDiscoveryCard[]; label: string; kind: SeedKind } | null {
  if (seed.kind === 'engine') {
    const c = concepts.find((x) => x.id === seed.id);
    if (!c) return null;
    const core = c.participants.map((p) => cards.find((x) => x.oracleId === p.oracleId)).filter((x): x is CollectionDiscoveryCard => !!x);
    return core.length === 2 ? { core, label: CONCEPT_TEXT[c.kind], kind: 'engine' } : null;
  }
  const card = cards.find((x) => x.oracleId === seed.id);
  return card ? { core: [card], label: card.name, kind: seed.kind } : null;
}

export function buildAround(state: CollectionState, seed: Seed, options: { commanderOracleId?: string } = {}): BuildAroundPlan | null {
  const { cards } = collectionDiscoveryInput(state);
  const report = discoverCollectionReport(cards, { perKind: 100000, perCard: 100000 });
  const resolved = resolveCore(seed, cards, report.concepts);
  if (!resolved) return null;
  const core = resolved.core;
  const coreIds = new Set(core.map((c) => c.oracleId));
  const coreIdentity = union(...core.map((c) => c.colorIdentity));
  const byOracle = new Map(cards.map((c) => [c.oracleId, c]));

  // Direct relations come from the discovery concepts: a concept that pairs a core card with another card.
  const complements = new Map<string, Complement>();
  const alternatives: { identity: string; partner: string }[] = [];
  for (const c of report.concepts) {
    const inCore = c.participants.filter((p) => coreIds.has(p.oracleId));
    if (inCore.length === 0) continue;
    const other = c.participants.find((p) => !coreIds.has(p.oracleId));
    if (!other) continue;
    const card = byOracle.get(other.oracleId);
    if (!card) continue;
    const limitation = c.limitation;
    const prev = complements.get(other.oracleId);
    const rank = (e: BuildEvidence) => (e === 'engine-verified' ? 3 : e === 'engine-verified-with-limitations' ? 2 : 1);
    if (prev && rank(prev.evidence) >= rank(c.evidence)) continue;
    complements.set(other.oracleId, {
      name: card.name, oracleId: card.oracleId, scryfallId: card.scryfallId, colorIdentity: card.colorIdentity, ownedUnassigned: card.ownedUnassigned,
      relation: 'direct', relationText: c.text, evidence: c.evidence, limitation, requiredColors: union(coreIdentity, card.colorIdentity),
    });
    alternatives.push({ identity: CONCEPT_TEXT[c.kind], partner: card.name });
  }

  const strengthByOracle = new Map<string, number>();
  // Indirect relations: mechanical links the concept classifier does not model (for example copying a triggered ability).
  for (const s of core) {
    for (const o of cards) {
      if (coreIds.has(o.oracleId) || !o.commanderLegal || o.ownedTotal < 1) continue;
      const rel = indirectRelation(s, o);
      if (!rel) continue;
      if (complements.has(o.oracleId)) continue;
      strengthByOracle.set(o.oracleId, rel.strength);
      complements.set(o.oracleId, {
        name: o.name, oracleId: o.oracleId, scryfallId: o.scryfallId, colorIdentity: o.colorIdentity, ownedUnassigned: o.ownedUnassigned,
        relation: 'indirect', relationText: rel.text, evidence: 'rules-reasoned', limitation: rel.limitation,
        requiredColors: union(coreIdentity, o.colorIdentity),
      });
    }
  }

  const complementList = [...complements.values()].sort((a, b) =>
    Number(b.relation === 'direct') - Number(a.relation === 'direct') || (strengthByOracle.get(b.oracleId) ?? 0) - (strengthByOracle.get(a.oracleId) ?? 0) || b.ownedUnassigned - a.ownedUnassigned || a.name.localeCompare(b.name, 'en'));

  // Commanders: owned, legal, with a copy not in a deck, and colour identity covering the core.
  const commanderCards = cards.filter((c) => isLegendaryCreature(c) && c.commanderLegal && c.ownedUnassigned >= 1);
  const commanders: CommanderOption[] = commanderCards
    .filter((c) => subset(coreIdentity, c.colorIdentity))
    .map((c) => ({
      name: c.name, oracleId: c.oracleId, scryfallId: c.scryfallId, colorIdentity: c.colorIdentity, ownedUnassigned: c.ownedUnassigned,
      fits: complementList.filter((x) => subset(x.requiredColors, c.colorIdentity)).length,
    }))
    .sort((a, b) => Number(b.oracleId === core[0].oracleId) - Number(a.oracleId === core[0].oracleId) || b.fits - a.fits || a.name.localeCompare(b.name, 'en'));

  const requested = options.commanderOracleId ? commanders.find((c) => c.oracleId === options.commanderOracleId) ?? null : null;
  const chosenCommander = requested ?? commanders[0] ?? null;
  const allowed = chosenCommander ? chosenCommander.colorIdentity : null;
  const fitting = complementList.filter((x) => (allowed ? subset(x.requiredColors, allowed) : true));

  // Preliminary skeleton: engine pieces first, then support by category, all owned and (if chosen) inside the commander's colours.
  const fitsColours = (c: CollectionDiscoveryCard) => (allowed ? subset(c.colorIdentity, allowed) : subset(c.colorIdentity, coreIdentity.length ? coreIdentity : c.colorIdentity));
  const skeleton: SkeletonSlot[] = [];
  const taken = new Set<string>();
  const push = (category: SkeletonSlot['category'], c: { name: string; scryfallId: string; oracleId: string; ownedUnassigned: number }) => {
    if (taken.has(c.oracleId) || skeleton.length >= SKELETON_TARGET) return;
    taken.add(c.oracleId);
    skeleton.push({ category, name: c.name, scryfallId: c.scryfallId, ownedUnassigned: c.ownedUnassigned });
  };
  for (const c of core) if (c.ownedUnassigned >= 1 && fitsColours(c) && c.commanderLegal) push('engine', c);
  for (const x of fitting.slice(0, 10)) if (x.ownedUnassigned >= 1 && byOracle.get(x.oracleId) && fitsColours(byOracle.get(x.oracleId)!)) push('engine', x);
  for (const rule of SKELETON_RULES) {
    let n = 0;
    for (const c of cards) {
      if (n >= rule.max) break;
      if (!c.commanderLegal || c.ownedUnassigned < 1 || /\bBasic\b|\bLand\b/.test(c.typeLine) || !fitsColours(c) || taken.has(c.oracleId)) continue;
      if (!rule.test(c.oracleText)) continue;
      push(rule.category, c);
      n++;
    }
  }

  const winConditions: { name: string; text: string }[] = [];
  if (chosenCommander) {
    const cmd = cards.find((c) => c.oracleId === chosenCommander.oracleId);
    if (cmd && /each opponent|commander damage|lose the game/i.test(stripReminderText(cmd.oracleText))) winConditions.push({ name: cmd.name, text: 'Commander text points at a win or damage condition (text reading, not simulated).' });
  }
  for (const s of skeleton.filter((x) => x.category === 'payoff')) winConditions.push({ name: s.name, text: 'Payoff text: damages or drains opponents (text reading, not simulated).' });

  const seedName = resolved.label;
  const mechanism = complementList.find((x) => x.relation === 'direct') ? 'a direct mechanical link' : complementList.length ? 'an indirect copy link' : 'no verified mechanical link yet';
  const identity = `Built around ${seedName}: ${complementList.length ? `${mechanism} to ${complementList.length} owned card${complementList.length === 1 ? '' : 's'}` : 'no verified mechanical hook in your collection; explore the commander\u2019s own text'}.`;

  return {
    seed: { kind: resolved.kind, name: seedName, colorIdentity: coreIdentity, ownedUnassigned: Math.min(...core.map((c) => c.ownedUnassigned)) },
    identity,
    commanders,
    chosenCommander,
    complements: fitting,
    skeleton,
    skeletonTarget: SKELETON_TARGET,
    winConditions,
    alternatives: alternatives.filter((a, i, arr) => arr.findIndex((b) => b.identity === a.identity && b.partner === a.partner) === i).slice(0, 6),
    limitations: [
      'Preliminary skeleton from owned cards only; it is not a tested or legal deck and does not allocate copies.',
      'Direct links are text-matched or engine-tested as labelled. Indirect links are reasoned from text and are not run in the engine.',
      'Win conditions come from card text and are not simulated.',
      `${skeleton.length} of ${SKELETON_TARGET} slots are filled from owned cards.`,
    ],
  };
}

