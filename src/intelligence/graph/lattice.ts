// Mechanical lattice: describes what each ability does, as classifications with evidence, confidence and explicit
// unknowns. Built on the existing structural facts (src/synergy/facts.ts) and text patterns. Experimental and
// read-only: nothing here changes scoring, Plan Fit, Brew Score, upgrade ranking, saved data or deck allocations.
import type { CardMetadata } from '../../models/collection';
import { extractCardFacts, type CardFacts } from '../../synergy/facts';
import { stripReminderText, isSacrificeCost } from '../../experimental/collection/collectionDiscovery';

/** Top-level dimensions. A card can participate in many at once. */
export const DIMENSIONS = [
  'resource-production',
  'resource-consumption',
  'resource-conversion',
  'trigger',
  'activation-cost',
  'replacement',
  'static',
  'ability-copy',
  'spell-copy',
  'token-generation',
  'counters',
  'zone-transition',
  'recursion',
  'timing',
  'targeting',
  'ownership-control',
  'combat',
  'opponent-interaction',
  'political',
  'repeatability',
  'win-condition',
  'dependency',
  'limitation',
  'card-advantage',
  'cost-modification',
  'choice',
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/**
 * Hierarchical concepts. A concept can have several parents: "Food creation" is a token creation, an artifact creation
 * and a resource production, and those relationships are kept separate rather than collapsed into one tag.
 */
export const CONCEPT_PARENTS: Record<string, string[]> = {
  'token:Food': ['token-generation', 'resource-production', 'token:artifact'],
  'token:Treasure': ['token-generation', 'resource-production', 'token:artifact'],
  'token:Clue': ['token-generation', 'resource-production', 'token:artifact'],
  'token:artifact': ['token-generation'],
  'token:creature': ['token-generation'],
  'consume:Food': ['resource-consumption'],
  'consume:Treasure': ['resource-consumption'],
  'consume:Clue': ['resource-consumption'],
  'consume:artifact': ['resource-consumption'],
  'consume:creature': ['resource-consumption'],
  'convert:artifact-to-mana': ['resource-conversion', 'consume:artifact'],
  'convert:food-to-life': ['resource-conversion', 'consume:Food'],
  'convert:mana': ['resource-conversion'],
  'event:creature-dies': ['trigger'],
  'event:token-created': ['trigger', 'token-generation'],
  'event:token-created:Food': ['trigger', 'token-generation'],
  'event:token-created:Treasure': ['trigger', 'token-generation'],
  'event:token-created:Clue': ['trigger', 'token-generation'],
  'event:token-created:artifact': ['trigger', 'token-generation'],
  'event:token-created:creature': ['trigger', 'token-generation'],
  'event:token-created:any': ['trigger', 'token-generation'],
  'event:cast-spell': ['trigger'],
  'event:enters': ['trigger', 'zone-transition'],
  'multiplier:token': ['replacement', 'token-generation'],
  'copy:triggered-ability': ['ability-copy'],
  'copy:spell': ['spell-copy'],
  'counter:plus-one': ['counters'],
  'recursion:graveyard-to-hand': ['recursion', 'zone-transition'],
  'timing:once-each-turn': ['timing', 'limitation'],
  'win:opponent-loss': ['win-condition', 'opponent-interaction'],
  'event:phase': ['trigger', 'timing'],
  'event:sacrifice:Food': ['trigger', 'resource-consumption'],
  'event:sacrifice:Treasure': ['trigger', 'resource-consumption'],
  'event:sacrifice:Clue': ['trigger', 'resource-consumption'],
  'event:sacrifice:artifact': ['trigger', 'resource-consumption'],
  'event:sacrifice:creature': ['trigger', 'resource-consumption'],
  'event:sacrifice:any': ['trigger', 'resource-consumption'],
  'event:attack': ['trigger', 'combat'],
  'event:land-entered': ['trigger', 'zone-transition'],
  'draw:cards': ['card-advantage'],
  'cost:modified': ['cost-modification'],
  'choice:modal': ['choice'],
  'political:gift-or-vote': ['political'],
};

export type Confidence = 'structural' | 'pattern' | 'unknown';

export interface Classification {
  dimension: Dimension;
  /** Concept id from CONCEPT_PARENTS, when the classification is specific enough to name one. */
  concept?: string;
  /** Exact sentence that produced this classification. */
  evidence: string;
  confidence: Exclude<Confidence, 'unknown'>;
  /** Which signal produced it: structural facts, a text pattern, or both. */
  source: 'facts' | 'text';
  /** Stable id of the pattern (for auditing and regression tests). */
  rule: string;
}

export interface Atom {
  /** cardKey#index, stable for one card record. */
  id: string;
  text: string;
  /** Ability kind inferred from shape; 'keyword' and 'flavour' are not mechanics. */
  kind: 'trigger' | 'activated' | 'replacement' | 'static' | 'spell-effect' | 'keyword';
  classifications: Classification[];
}

export interface CardLattice {
  oracleId: string;
  name: string;
  atoms: Atom[];
  /** Dimensions with at least one classification, deduplicated. */
  dimensions: Dimension[];
  /** Concepts implied by classifications, including every ancestor in CONCEPT_PARENTS. */
  concepts: string[];
  /** Sentences no rule classified. Reported, never hidden. */
  unknown: string[];
  facts: CardFacts;
}

type Rule = { id: string; dimension: Dimension; concept?: string; conceptOf?: (s: string) => string; test: (s: string) => boolean };
/** Rules that only say a sentence has a shape (a trigger, a cost, a target). They do not explain what it does. */
const GENERIC_RULES = new Set(['trig-generic', 'act-cost', 'rep-repeatable', 'target-any', 'opp-target', 'combat', 'control', 'dep-condition', 'limit-cant', 'static-buff', 'counter-generic', 'zone-exile', 'timing-flash-sorcery']);

const rx = (re: RegExp) => (s: string) => re.test(s);
const TRIGGER = /^(Whenever|When|At the beginning of)\b/i;
const ACTIVATED = /^(\{[^}]*\}|Sacrifice|Pay|Discard|Exile|Remove|Tap|Return)[^:\n]*:/i;

/** The sacrifice event names the object sacrificed, so a Food payoff is not linked to every sacrifice outlet. */
function sacrificeEvent(s: string): string {
  const m = /\bsacrifice (?:a|an|one or more|another|two|\w+) (Food|Treasure|Clue|artifact|creature)s?\b/i.exec(s);
  return `event:sacrifice:${m ? m[1] : 'any'}`;
}

/** A token-creation listener names the token type it reacts to, when its text does. */
function tokenEvent(s: string): string {
  const m = /\bcreate (?:one or more |a |an |two )?(Food|Treasure|Clue|artifact|creature)s?\b|\b(Food|Treasure|Clue)s? tokens?\b/i.exec(s);
  return `event:token-created:${m ? (m[1] ?? m[2]) : 'any'}`;
}

const RULES: Rule[] = [
  // Resource production and consumption: tokens and sacrifice costs.
  { id: 'prod-food', dimension: 'resource-production', concept: 'token:Food', test: rx(/\bcreate\b[^.]*\bFood\b/i) },
  { id: 'prod-treasure', dimension: 'resource-production', concept: 'token:Treasure', test: rx(/\bcreate\b[^.]*\bTreasure\b/i) },
  { id: 'prod-clue', dimension: 'resource-production', concept: 'token:Clue', test: rx(/\bcreate\b[^.]*\bClue\b/i) },
  { id: 'prod-mana', dimension: 'resource-production', concept: 'convert:mana', test: rx(/\bAdd (\{[^}]+\}|one|two|three|four|\w+ mana)/) },
  { id: 'draw-cards', dimension: 'card-advantage', concept: 'draw:cards', test: rx(/\bdraws? (a|an|two|three|four|X|\w+) cards?\b/i) },
  { id: 'cost-mod', dimension: 'cost-modification', concept: 'cost:modified', test: rx(/\bcosts? (\{[^}]+\}|less|\{?X\}?)|\badditional cost\b|\bcosts? \d+ less\b/i) },
  { id: 'choice-modal', dimension: 'choice', concept: 'choice:modal', test: rx(/^Choose (one|two|any number|one or both)\b/i) },
  { id: 'cons-sac-food', dimension: 'resource-consumption', concept: 'consume:Food', test: (s) => isSacrificeCost(s) && /\bFood\b/.test(s) },
  { id: 'cons-sac-treasure', dimension: 'resource-consumption', concept: 'consume:Treasure', test: (s) => isSacrificeCost(s) && /\bTreasure\b/.test(s) },
  { id: 'cons-sac-clue', dimension: 'resource-consumption', concept: 'consume:Clue', test: (s) => isSacrificeCost(s) && /\bClue\b/.test(s) },
  { id: 'cons-sac-artifact', dimension: 'resource-consumption', concept: 'consume:artifact', test: (s) => isSacrificeCost(s) && /\bartifact\b/i.test(s) },
  { id: 'cons-sac-creature', dimension: 'resource-consumption', concept: 'consume:creature', test: (s) => isSacrificeCost(s) && /\bcreature\b/i.test(s) },
  { id: 'conv-artifact-mana', dimension: 'resource-conversion', concept: 'convert:artifact-to-mana', test: (s) => isSacrificeCost(s) && /\bartifact\b/i.test(s) && /\bAdd \{/.test(s) },
  { id: 'conv-food-life', dimension: 'resource-conversion', concept: 'convert:food-to-life', test: (s) => /\bsacrifice a Food\b/i.test(s) && /\bgain \d+ life\b/i.test(s) },

  // Token generation and multipliers.
  { id: 'tok-create', dimension: 'token-generation', test: rx(/\bcreate (a|an|one|two|three|\w+) [^.]*\btokens?\b/i) },
  { id: 'mult-token', dimension: 'replacement', concept: 'multiplier:token', test: rx(/\bwould create\b[^.]*\btoken|\btwice that many\b|\binstead create\b/i) },

  // Triggers.
  { id: 'trig-sac', dimension: 'trigger', conceptOf: sacrificeEvent, test: (s) => TRIGGER.test(s) && /\bsacrifice\b/i.test(s) },
  { id: 'trig-dies', dimension: 'trigger', concept: 'event:creature-dies', test: (s) => TRIGGER.test(s) && /\bdies\b/i.test(s) },
  { id: 'trig-token', dimension: 'trigger', conceptOf: tokenEvent, test: (s) => TRIGGER.test(s) && /\bcreate\b[^.]*\btoken|\bcreate one or more\b/i.test(s) },
  { id: 'trig-cast', dimension: 'trigger', concept: 'event:cast-spell', test: (s) => TRIGGER.test(s) && /\bcast\b/i.test(s) },
  { id: 'trig-enters', dimension: 'trigger', concept: 'event:enters', test: (s) => TRIGGER.test(s) && /\benters\b/i.test(s) },
  { id: 'trig-phase', dimension: 'trigger', concept: 'event:phase', test: (s) => TRIGGER.test(s) && /\b(beginning of|end step|upkeep|combat)\b/i.test(s) },
  { id: 'trig-attack', dimension: 'trigger', concept: 'event:attack', test: (s) => TRIGGER.test(s) && /\battacks?\b|\bblocks?\b/i.test(s) },
  { id: 'trig-land', dimension: 'trigger', concept: 'event:land-entered', test: (s) => TRIGGER.test(s) && /\b(land|lands)\b[^.]*\benters\b|\blandfall\b/i.test(s) },
  { id: 'trig-generic', dimension: 'trigger', test: (s) => TRIGGER.test(s) },
  { id: 'act-cost', dimension: 'activation-cost', test: (s) => ACTIVATED.test(s) },
  { id: 'rep-repeatable', dimension: 'repeatability', test: (s) => ACTIVATED.test(s) && /\{T\}/.test(s) },

  // Copying.
  { id: 'copy-ability', dimension: 'ability-copy', concept: 'copy:triggered-ability', test: rx(/\bcopy target (activated or triggered|triggered or activated|triggered) abilit(y|ies)\b/i) },
  { id: 'copy-spell', dimension: 'spell-copy', concept: 'copy:spell', test: rx(/\bcopy (that|target)\b[^.]*\bspell\b/i) },

  // Counters, zones, recursion.
  { id: 'counter-plus', dimension: 'counters', concept: 'counter:plus-one', test: rx(/\+1\/\+1 counters?\b/i) },
  { id: 'counter-generic', dimension: 'counters', test: rx(/\bcounters? on\b|\bput (a|an|one|two|three|\w+) [^.]*counters?\b/i) },
  { id: 'zone-battlefield', dimension: 'zone-transition', concept: 'event:enters', test: rx(/\bto the battlefield\b|\benters the battlefield\b/i) },
  { id: 'zone-exile', dimension: 'zone-transition', test: rx(/\bexile\b/i) },
  { id: 'recur-gy', dimension: 'recursion', concept: 'recursion:graveyard-to-hand', test: rx(/\breturn\b[^.]*\bfrom your graveyard\b/i) },

  // Timing, targeting, control, combat, opponents, political, win conditions, dependencies, limits.
  { id: 'timing-once', dimension: 'timing', concept: 'timing:once-each-turn', test: rx(/\bonly once each turn\b|\bonce each turn\b/i) },
  { id: 'timing-flash-sorcery', dimension: 'timing', test: rx(/\bat instant speed\b|\bflash\b|\bsorcery speed\b/i) },
  { id: 'target-any', dimension: 'targeting', test: rx(/\btarget\b/i) },
  { id: 'control', dimension: 'ownership-control', test: rx(/\bgain control\b|\bcontrol of\b|\byou control\b/i) },
  { id: 'combat', dimension: 'combat', test: rx(/\battacks?\b|\bblocks?\b|\bcombat damage\b/i) },
  { id: 'opp-target', dimension: 'opponent-interaction', test: rx(/\btarget opponent\b|\beach opponent\b|\bopponent\b/i) },
  { id: 'political-gift', dimension: 'political', concept: 'political:gift-or-vote', test: rx(/\bgift\b|\bvote\b|\bmonarch\b|\bpromise\b/i) },
  { id: 'win-drain', dimension: 'win-condition', concept: 'win:opponent-loss', test: rx(/\beach opponent loses\b|\bloses? \d+ life\b|\bdeals? \d+ damage to each opponent\b|\byou win the game\b/i) },
  { id: 'dep-condition', dimension: 'dependency', test: rx(/\bif you control\b|\bas long as\b|\bfor each\b|\bif\b/i) },
  { id: 'limit-cant', dimension: 'limitation', test: rx(/\bcan't\b|\bcannot\b|\bonly if\b|\bonly as\b/i) },
  { id: 'static-buff', dimension: 'static', test: rx(/\bget[s]? [+-]\d|\bhave\b|\bgains? [a-z]+\b/i) },
];

/** Split oracle text into ability atoms. Modal bullets stay with the mode line they belong to. */
const KEYWORD_LINE = /^(Enchant|Equip|Crew|Convoke|Changeling|Flying|Trample|Haste|Vigilance|Lifelink|Deathtouch|Menace|Reach|Hexproof|Ward|Flash|Food|Kicker|Cycling|Offspring|Partner|Defender|Prowess|Flanking|Wither|Infect|Fear|Intimidate|Shroud|Skulk|Surveil|Scry|Madness|Ninjutsu|Landwalk|Unearth|Embalm|Eternalize|Exalted|Afflict|Cascade|Delve|Improvise|Affinity|Dash|Evoke|Retrace|Storm|Suspend)\b[^.:]*$/;

export function splitAtoms(oracleText: string): { text: string; kind: Atom['kind'] }[] {
  const raw = stripReminderText(oracleText || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const out: { text: string; kind: Atom['kind'] }[] = [];
  for (const line of raw) {
    if (/^•/.test(line) && out.length) {
      out[out.length - 1].text += ' ' + line;
      continue;
    }
    const kind: Atom['kind'] = KEYWORD_LINE.test(line) && line.length <= 60
      ? 'keyword'
      : TRIGGER.test(line)
      ? 'trigger'
      : ACTIVATED.test(line)
        ? 'activated'
        : /\binstead\b|\bwould\b/.test(line)
          ? 'replacement'
          : /^(Flying|Trample|Haste|Vigilance|Lifelink|Deathtouch|Menace|Reach|Hexproof|Ward|Flash|Food|Kicker|Cycling|Equip|Scry|Offspring|Partner|Commander|Defender)\b/.test(line)
            ? 'keyword'
            : /\b(Sorcery|Instant|Creature|Artifact|Enchantment|Planeswalker|Land)\b/.test(line) && line.length < 60
              ? 'keyword'
              : 'static';
    out.push({ text: line, kind });
  }
  return out;
}

function classifySentence(sentence: string, factsHit: Set<string>): Classification[] {
  const found: Classification[] = [];
  for (const rule of RULES) {
    if (!rule.test(sentence)) continue;
    found.push({ dimension: rule.dimension, concept: rule.conceptOf ? rule.conceptOf(sentence) : rule.concept, evidence: sentence, confidence: 'pattern', source: 'text', rule: rule.id });
  }
  // A sentence with only generic shape matches is still unexplained: report it as unknown, not as understood.
  if (found.length && found.every((c) => GENERIC_RULES.has(c.rule))) return [];
  // Structural facts upgrade a matching classification to structural confidence.
  for (const c of found) if (c.concept?.startsWith('token:') && factsHit.has(c.concept)) c.confidence = 'structural';
  return found;
}

/** Full lattice for one card. Every classification keeps its evidence; unmatched sentences are listed as unknown. */
export function latticeFor(card: CardMetadata): CardLattice {
  const facts = extractCardFacts(card as CardMetadata & { colors?: never });
  const factsHit = new Set<string>();
  for (const face of facts.faces) {
    for (const t of face.createsTokens) for (const type of t.tokenTypes ?? []) factsHit.add(`token:${type}`);
  }
  const atoms: Atom[] = [];
  const unknown: string[] = [];
  const key = card.oracleId || `name:${card.name}`;
  splitAtoms(card.oracleText ?? '').forEach((a, i) => {
    const sentences = a.kind === 'keyword' ? [] : a.text.split(/(?<=\.)\s+(?=[A-Z•{"])/);
    const classifications: Classification[] = [];
    for (const s of sentences) classifications.push(...classifySentence(s, factsHit));
    const atom: Atom = { id: `${key}#${i}`, text: a.text, kind: a.kind, classifications };
    if (a.kind !== 'keyword' && classifications.length === 0) unknown.push(a.text);
    atoms.push(atom);
  });
  const dims = new Set<Dimension>();
  const concepts = new Set<string>();
  for (const a of atoms) for (const c of a.classifications) {
    dims.add(c.dimension);
    if (c.concept) addWithAncestors(c.concept, concepts);
  }
  // Structural token facts also imply their concept even when the text rule missed the wording.
  for (const h of factsHit) {
    addWithAncestors(h, concepts);
    dims.add('token-generation');
  }
  return { oracleId: card.oracleId ?? '', name: card.name, atoms, dimensions: [...dims].sort(), concepts: [...concepts].sort(), unknown, facts };
}

function addWithAncestors(concept: string, into: Set<string>) {
  if (into.has(concept)) return;
  into.add(concept);
  for (const p of CONCEPT_PARENTS[concept] ?? []) if (CONCEPT_PARENTS[p]) addWithAncestors(p, into);
}

/** Coverage over a set of lattices: how much of the oracle text is explained, and by which confidence. */
export function coverage(lattices: CardLattice[]) {
  let atoms = 0, explained = 0, structural = 0, pattern = 0, unknownSentences = 0, cardsWithAnyDimension = 0;
  for (const l of lattices) {
    if (l.dimensions.length) cardsWithAnyDimension++;
    for (const a of l.atoms) {
      if (a.kind === 'keyword') continue;
      atoms++;
      if (a.classifications.length) explained++;
      if (a.classifications.some((c) => c.confidence === 'structural')) structural++;
      else if (a.classifications.length) pattern++;
    }
    unknownSentences += l.unknown.length;
  }
  return { cards: lattices.length, cardsWithAnyDimension, atoms, explainedAtoms: explained, structuralAtoms: structural, patternOnlyAtoms: pattern, unknownAtoms: unknownSentences, explainedShare: atoms ? explained / atoms : 0 };
}
