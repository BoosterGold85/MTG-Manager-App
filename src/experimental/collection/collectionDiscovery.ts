// Collection Discovery: a collection-wide scope, separate from Deck Discovery.
//
// It searches owned cards for complementary mechanical roles (producer and consumer pairs) without a selected deck.
// Output is a set of CONCEPTS. A concept is a text-level pattern match on Oracle text plus ownership and identity
// checks. It is NOT a legal deck upgrade and NOT an outcome claim. Engine verification is recorded only for concepts
// whose outcome has been demonstrated by a test (see VERIFIED_PAIRS), and is labelled as such.
//
// Eligibility is checked per card: commander legality from metadata, available physical copies (quantityUnassigned),
// and the combined colour identity a concept requires. Potential commanders are owned legendary creatures whose colour
// identity contains that combined identity.

import { makesPermanentLeave, paysOffWhenPermanentLeaves, triggersLeavePayoff } from './leavesBattlefield';

export interface CollectionDiscoveryCard {
  scryfallId: string;
  oracleId: string;
  name: string;
  typeLine: string;
  oracleText: string;
  colorIdentity: string[];
  /** Commander legality from card metadata (`legalities.commander === 'legal'`). */
  commanderLegal: boolean;
  /** Owned physical copies not assigned to any deck. */
  ownedUnassigned: number;
  /** Owned physical copies in total. */
  ownedTotal: number;
}

/** Optional deck context. Collection Discovery is deck-free; a concept that uses a card already in a deck is flagged, not hidden. */
export interface DiscoveryOptions {
  perKind?: number;
  perCard?: number;
  /** Oracle identities already present in any deck (any quantity). */
  deckOracleIds?: string[];
}

export type ConceptKind =
  | 'treasure-food-clue-sacrifice'
  | 'token-multiplier'
  | 'sacrifice-death-engine'
  | 'blink-enter-engine'
  | 'recursion-loop'
  | 'artifact-mana-conversion'
  | 'sacrifice-draw'
  | 'leaves-battlefield-payoff';

export const CONCEPT_TEXT: Record<ConceptKind, string> = {
  'treasure-food-clue-sacrifice': 'Makes Food, Treasure or Clue tokens and rewards sacrificing them',
  'token-multiplier': 'Creates tokens and multiplies or substitutes token creation',
  'sacrifice-death-engine': 'Sacrifices a creature to trigger a death payoff (usually one-shot value, not a loop)',
  'blink-enter-engine': 'Blinks a creature to trigger its enters-the-battlefield ability again',
  'recursion-loop': 'Returns cards from the graveyard that other cards put there',
  'artifact-mana-conversion': 'Turns sacrificed artifact tokens into mana',
  'sacrifice-draw': 'Sacrifices a permanent to draw cards',
  // Last on purpose: kinds share the per-card limit in this order, so this one never displaces an earlier suggestion.
  'leaves-battlefield-payoff': 'Makes a permanent leave the battlefield to trigger a payoff for it leaving',
};

/** Evidence tiers, kept distinct. Only `engine-verified` requires a demonstrated outcome. */
export type Evidence = 'text-matched' | 'engine-verified' | 'engine-verified-with-limitations';

export interface Participant {
  scryfallId: string;
  oracleId: string;
  name: string;
  role: 'producer' | 'consumer';
  colorIdentity: string[];
  ownedUnassigned: number;
  ownedTotal: number;
  commanderLegal: boolean;
}

/** Mechanism facts derived from the Oracle text of the two participants. Used for ranking and family grouping. */
export interface MechanismFlags {
  /** The producer's created token type is the type the consumer uses (Food to Food, Treasure to Treasure). */
  specificResource: boolean;
  /** One side is an activated ability (a cost, then an effect), so it can be used repeatedly. */
  repeatable: boolean;
  /** A multiplier that names no token type, so it amplifies anything (Doubling Season). */
  genericAmplifier: boolean;
  /** The replacement doubles the count ("twice that many"). False for a fixed extra token (Peregrin Took). */
  doubling: boolean;
  /** The payoff is the producer's own death ("When this creature dies"), so it needs a sacrifice or destruction. */
  selfDeathPayoff: boolean;
  /** Stable key for an interaction family: the same mechanism with different cards. */
  familyKey: string;
}

export interface Concept {
  id: string;
  kind: ConceptKind;
  text: string;
  participants: [Participant, Participant];
  requiredColors: string[];
  flags: MechanismFlags;
  /** True when both participants are commander legal and have at least one unassigned physical copy. */
  availableNow: boolean;
  /** Participants whose Oracle identity is already in a deck. A legal upgrade for that deck must not reuse them. */
  alreadyInDeck: string[];
  potentialCommanders: { name: string; scryfallId: string }[];
  evidence: Evidence;
  limitation: string;
}

const isLegendaryCreature = (c: CollectionDiscoveryCard) => /\bLegendary\b/.test(c.typeLine) && /\bCreature\b/.test(c.typeLine);

// Role predicates. Each matches Oracle text only; none asserts an outcome.
export const ROLES = {
  makesFoodTreasureClue: (t: string) => /\bcreate\b[^.]*\b(Food|Treasure|Clue)\b[^.]*\btoken/i.test(t) || /\bcreate (a|an|two|three|\w+) (Food|Treasure|Clue)\b/i.test(t),
  makesTokens: (t: string) => /\bcreate\b[^.]*\btokens?\b/i.test(t) || /\bcreate (a|an|two|three|\w+) [^.]*\btoken/i.test(t),
  // Must be about tokens: a counter doubler ("twice that many ... counters") is not a token multiplier.
  // A replacement effect: it must say "would" ("If you would create ..."). A conditional add-on inside a trigger
  // ("If you rolled 6 or higher, instead create that token and a Treasure") is not a multiplier.
  multipliesTokens: (t: string) => sentences(t).some((x) => /\btokens?\b/i.test(x) && /\bwould (create|be created)\b|twice that many|instead create/i.test(x)),
  sacrificesOwnPermanent: (t: string) => sentences(t).some((x) => isSacrificeCost(x) && /\bSacrifice (a|an|another|one or more|two) (creature|artifact|Food|Treasure|Clue|token)s?\b/i.test(x)),
  sacrificesCreatureOrArtifact: (t: string) => sentences(t).some((x) => isSacrificeCost(x) && /\bsacrifice (a|an|another|one or more|two) (creature|artifact)s?\b/i.test(x)),
  sacrificePayoff: (t: string) => /\bwhenever you sacrifice\b|\bwhen you sacrifice\b|\bwhenever (a|another) [^.]*\b(is sacrificed|dies)\b/i.test(t),
  deathTrigger: (t: string) => /\b(whenever|when) [^.,]*\bdies\b/i.test(t),
  etbCreature: (t: string) => /\b(when|whenever) (?!another\b)[^.,]*\benters\b/i.test(t),
  blinks: (t: string) => /\bexile (target|up to one|a|another) [^.]*, then return [^.]*\bto the battlefield\b/i.test(t),
  returnsFromGraveyard: (t: string) => /\breturn (target|up to|a|an|all|each)? ?[^.]*\bfrom (your|a|an|your) graveyard\b/i.test(t),
  putsIntoGraveyard: (t: string) => /\bdies\b|\bdiscard|\bput into (your|a) graveyard|\bmill\b/i.test(t),
  artifactSacMana: (t: string) => /\bSacrifice (an|a) (artifact|Food|Treasure|Clue)[^:.\n]*:\s*Add (\{|one |two |three |\w+ mana)/i.test(t),
  sacrificeDraws: (t: string) => /\bSacrifice[^:.\n]*:[^.\n]*\bdraw\b/i.test(t) || /\bwhen(ever)? you sacrifice[^.]*\bdraw\b/i.test(t),
};

export function isProducerOf(kind: ConceptKind, c: CollectionDiscoveryCard): boolean {
  const t = c.oracleText;
  switch (kind) {
    case 'treasure-food-clue-sacrifice': return createdTypes(t).size > 0;
    case 'token-multiplier': return ROLES.makesTokens(t) && !ROLES.multipliesTokens(t);
    case 'sacrifice-death-engine': return ROLES.sacrificesOwnPermanent(t);
    case 'blink-enter-engine': return ROLES.blinks(t);
    case 'recursion-loop': return ROLES.returnsFromGraveyard(t);
    case 'artifact-mana-conversion': return createdTypes(t).size > 0;
    case 'sacrifice-draw': return ROLES.sacrificesOwnPermanent(t);
    case 'leaves-battlefield-payoff': return makesPermanentLeave(c);
  }
}

export function isConsumerOf(kind: ConceptKind, c: CollectionDiscoveryCard): boolean {
  const t = c.oracleText;
  switch (kind) {
    case 'treasure-food-clue-sacrifice': return ROLES.sacrificePayoff(t) && sacrificedTypes(t).size > 0;
    case 'token-multiplier': return ROLES.multipliesTokens(t);
    // "Whenever equipped creature dies" needs an equipment setup this scope does not model (Avarice Amulet).
    case 'sacrifice-death-engine': return ROLES.deathTrigger(t) && !ROLES.sacrificesOwnPermanent(t) && !/\bequipped creature dies\b/i.test(t);
    case 'blink-enter-engine': return ROLES.etbCreature(t) && /\bCreature\b/.test(c.typeLine);
    case 'recursion-loop': return ROLES.putsIntoGraveyard(t) && !ROLES.returnsFromGraveyard(t);
    case 'artifact-mana-conversion': return ROLES.artifactSacMana(t);
    case 'sacrifice-draw': return ROLES.sacrificeDraws(t);
    case 'leaves-battlefield-payoff': return paysOffWhenPermanentLeaves(c);
  }
}

/** Pair-level checks the regex roles cannot express. Each one is required by the Mechanist review. */
export function pairTypeCheck(kind: ConceptKind, p: CollectionDiscoveryCard, q: CollectionDiscoveryCard): boolean {
  switch (kind) {
    case 'treasure-food-clue-sacrifice':
      // The producer must create the very token type the consumer sacrifices (Nuka-Cola needs Food, not Treasure).
      return intersects(createdTypes(p.oracleText), sacrificedTypes(q.oracleText));
    case 'artifact-mana-conversion':
      // The sacrifice-for-mana ability must sacrifice a token type the producer actually creates (Goose: Food, not Treasure).
      return intersects(createdTypes(p.oracleText), sacrificedTypes(q.oracleText));
    case 'sacrifice-death-engine':
      // The outlet must sacrifice a creature or artifact; a Food sacrifice never kills a creature (Gilded Goose).
      return ROLES.sacrificesCreatureOrArtifact(p.oracleText);
    case 'token-multiplier': {
      // A multiplier that names token types only applies to those types (Academy Manufactor: Clue, Food, Treasure).
      // "artifact tokens" restricts the replacement to artifact tokens: the producer must create one (Food, Treasure, Clue,
      // or text that says it creates an artifact). A creature token is not affected (Stridehangar Automaton).
      if (/\bartifact tokens\b/i.test(q.oracleText)) {
        const makesArtifact = createdTypes(p.oracleText).size > 0 || /\bcreate\b[^.]*\bartifact\b/i.test(unconditional(p.oracleText));
        if (!makesArtifact) return false;
      }
      const named = new Set([...q.oracleText.matchAll(/\b(Food|Treasure|Clue)\b/g)].map((m) => m[1]));
      if (!named.size) return true;
      return intersects(createdTypes(p.oracleText), named);
    }
    case 'leaves-battlefield-payoff':
      // The destination, type, token status and every other stated requirement must fit (see leavesBattlefield.ts).
      return triggersLeavePayoff(p, q);
    default:
      return true;
  }
}

/**
 * Kinds disabled until their checks exist. Recursion needs the returned card's type checked against the
 * consumer's chosen types; sacrifice-draw has no producer that can feed it (a sacrifice-draw card draws only on its
 * own sacrifice). See the Mechanist review in docs/PERSONAL-BREW-FINDINGS-REGISTER.md.
 */
export const DISABLED_KINDS: ConceptKind[] = ['recursion-loop', 'sacrifice-draw'];
export const KINDS = (Object.keys(CONCEPT_TEXT) as ConceptKind[]).filter((k) => !DISABLED_KINDS.includes(k));

/**
 * Pairs whose outcome is demonstrated by a passing engine test (tests/unit/collectionEngineVerified.test.ts).
 * Keyed by kind and the two card names, sorted. Only a test in the repository may add an entry.
 */
export const VERIFIED_PAIRS: Record<string, { evidence: Evidence; limitation: string }> = {
  'token-multiplier|Academy Manufactor|Gleaming Barrier': {
    evidence: 'engine-verified-with-limitations',
    limitation: 'Demonstrated with Deadly Dispute as the sacrifice outlet (an extra card, not part of this pair). Barrier must die; a sacrifice or destruction is required. Engine verifies Manufactor replacement and Barrier death Treasure only.',
  },
};
export const verifiedKey = (kind: ConceptKind, a: string, b: string) => `${kind}|${[a, b].sort().join('|')}`;

/** Reminder text is removed, except rules-bearing reminders that describe a replacement (e.g. finality counters). */
export function stripReminderText(text: string): string {
  return text.replace(/\(([^)]*)\)/g, (match, inner: string) => (/\bwould\b/i.test(inner) ? match : ''));
}

/** Unconditional sentences only: a sentence that begins with "If" is a condition, not a guaranteed event. */
const unconditional = (t: string) => t.split(/(?<=[.\n])\s+|\n/).filter((sentence) => !/^\s*If\b/.test(sentence)).join(' ');
const CREATED = /\bcreate\b[^.]*?\b(Food|Treasure|Clue)\b/gi;
export function createdTypes(t: string): Set<string> {
  return new Set([...unconditional(t).matchAll(CREATED)].map((m) => m[1]));
}
export function sacrificedTypes(t: string): Set<string> {
  return new Set([...t.matchAll(/\bsacrifice (?:a|an|another|one or more|two|three)?\s*(Food|Treasure|Clue)s?\b/gi)].map((m) => m[1]));
}
export function sentences(t: string): string[] {
  return t.split(/(?<=[.\n])\s+|\n/).filter(Boolean);
}
/** A sacrifice that is a cost: in an activated ability (before a colon) or an additional-cost sentence. */
export function isSacrificeCost(sentence: string): boolean {
  return /^[^:]*:/.test(sentence) && !/^\s*(Whenever|When|If|At)\b/i.test(sentence) || /\badditional cost\b/i.test(sentence);
}
const intersects = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

const sortIds = (a: string[]) => [...new Set(a)].sort();

/**
 * Builds concepts from owned cards. Bounded: at most `perKind` concepts per kind and each card appears in at most
 * `perCard` concepts, so common pairings do not flood the result.
 */
export interface KindStats {
  kind: ConceptKind;
  producers: number;
  consumers: number;
  /** Ordered pairs with two different Oracle identities, before the type check. */
  candidatePairs: number;
  rejectedSameIdentity: number;
  rejectedTypeCheck: number;
  /** Pairs that passed every filter. */
  passingPairs: number;
  /** Passing pairs left out by the per-card cap (after the per-kind rank). */
  rejectedPerCard: number;
  /** Passing pairs left out because the per-kind limit was reached. */
  rejectedPerKind: number;
  emitted: number;
}

export interface DiscoveryReport {
  concepts: Concept[];
  /** Eligible cards after the commander-legal and owned filters. */
  eligibleCards: number;
  /** Eligible cards with at least one recognised producer or consumer role. */
  classifiedCards: number;
  /** Eligible cards that are not disabled-kind producers/consumers and have no recognised role. */
  unclassifiedCards: number;
  kinds: KindStats[];
  /** Concepts whose participant pair also appears under another kind (kept once, by first kind). */
  duplicateAcrossKinds: number;
  /** Multi-card chains (three or more cards). Not modelled by this scope. */
  multiCardChains: number;
  disabledKinds: ConceptKind[];
}

export function discoverCollection(cards: CollectionDiscoveryCard[], options: DiscoveryOptions = {}): Concept[] {
  return discoverCollectionReport(cards, options).concepts;
}

export function discoverCollectionReport(cards: CollectionDiscoveryCard[], options: DiscoveryOptions = {}): DiscoveryReport {
  const perKind = options.perKind ?? 3;
  const perCard = options.perCard ?? 2;
  const inDeck = new Set(options.deckOracleIds ?? []);
  const usage = new Map<string, number>();
  const out: Concept[] = [];
  const kindStats: KindStats[] = [];
  const seenPairs = new Set<string>();
  let duplicateAcrossKinds = 0;
  // Reminder text is not an ability of the card (it describes a token's or keyword's rules), so it is removed before matching.
  const eligible = cards
    .filter((c) => c.commanderLegal && c.ownedTotal > 0)
    .map((c) => ({ ...c, oracleText: stripReminderText(c.oracleText) }));
  for (const kind of KINDS) {
    const producers = eligible.filter((c) => isProducerOf(kind, c));
    const consumers = eligible.filter((c) => isConsumerOf(kind, c));
    const st: KindStats = { kind, producers: producers.length, consumers: consumers.length, candidatePairs: 0, rejectedSameIdentity: 0, rejectedTypeCheck: 0, passingPairs: 0, rejectedPerCard: 0, rejectedPerKind: 0, emitted: 0 };
    kindStats.push(st);
    const candidates: Concept[] = [];
    for (const p of producers) for (const q of consumers) {
      st.candidatePairs++;
      // Two printings of one card are one card; a concept needs two different Oracle identities.
      if (p.oracleId === q.oracleId) { st.rejectedSameIdentity++; continue; }
      if (!pairTypeCheck(kind, p, q)) { st.rejectedTypeCheck++; continue; }
      st.passingPairs++;
      const requiredColors = sortIds([...p.colorIdentity, ...q.colorIdentity]);
      const flags = mechanismFlags(kind, p, q);
      const participants: [Participant, Participant] = [toParticipant(p, 'producer'), toParticipant(q, 'consumer')];
      const availableNow = participants.every((x) => x.ownedUnassigned > 0);
      const potentialCommanders = eligible
        .filter((c) => isLegendaryCreature(c) && requiredColors.every((col) => c.colorIdentity.includes(col)))
        .map((c) => ({ name: c.name, scryfallId: c.scryfallId }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en'));
      const id = `${kind}:${p.oracleId}:${q.oracleId}`;
      const verified = VERIFIED_PAIRS[verifiedKey(kind, p.name, q.name)];
      candidates.push({
        id,
        kind,
        text: CONCEPT_TEXT[kind],
        participants,
        requiredColors,
        flags,
        availableNow,
        alreadyInDeck: participants.filter((x) => inDeck.has(x.oracleId)).map((x) => x.name),
        potentialCommanders,
        evidence: verified ? verified.evidence : 'text-matched',
        limitation: verified ? verified.limitation : 'Oracle text matched only. Outcome not demonstrated; needs engine verification or review.',
      });
    }
    // Rank: available first, then fewer required colours (easier to build), then more commander options.
    candidates.sort((a, b) =>
      Number(b.availableNow) - Number(a.availableNow) ||
      a.requiredColors.length - b.requiredColors.length ||
      b.potentialCommanders.length - a.potentialCommanders.length ||
      a.id.localeCompare(b.id, 'en'));
    let taken = 0;
    for (const c of candidates) {
      const pairKey = [...c.participants.map((x) => x.oracleId)].sort().join('|');
      if (seenPairs.has(pairKey)) { duplicateAcrossKinds++; continue; }
      if (taken >= perKind) { st.rejectedPerKind++; continue; }
      const ids = c.participants.map((x) => x.oracleId);
      if (ids.some((id) => (usage.get(id) ?? 0) >= perCard)) { st.rejectedPerCard++; continue; }
      ids.forEach((id) => usage.set(id, (usage.get(id) ?? 0) + 1));
      seenPairs.add(pairKey);
      out.push(c);
      taken++;
      st.emitted++;
    }
  }
  const hasRole = (c: CollectionDiscoveryCard) => KINDS.some((k) => isProducerOf(k, c) || isConsumerOf(k, c));
  const classifiedCards = eligible.filter(hasRole).length;
  const allKinds = Object.keys(CONCEPT_TEXT) as ConceptKind[];
  const anyRoleIncludingDisabled = (c: CollectionDiscoveryCard) => allKinds.some((k) => isProducerOf(k, c) || isConsumerOf(k, c));
  return {
    concepts: out,
    eligibleCards: eligible.length,
    classifiedCards,
    unclassifiedCards: eligible.filter((c) => !anyRoleIncludingDisabled(c)).length,
    kinds: kindStats,
    duplicateAcrossKinds,
    multiCardChains: 0,
    disabledKinds: DISABLED_KINDS,
  };
}

const ACTIVATED = /^(\{[^}]*\}|Sacrifice|Pay)[^:\n]*:/m;
export function mechanismFlags(kind: ConceptKind, p: CollectionDiscoveryCard, q: CollectionDiscoveryCard): MechanismFlags {
  const created = createdTypes(p.oracleText);
  const sacrificed = sacrificedTypes(q.oracleText);
  const named = new Set([...q.oracleText.matchAll(/\b(Food|Treasure|Clue)\b/g)].map((m) => m[1]));
  const specificResource = intersects(created, kind === 'token-multiplier' ? named : sacrificed);
  const genericAmplifier = kind === 'token-multiplier' && named.size === 0;
  const repeatable = ACTIVATED.test(p.oracleText) || ACTIVATED.test(q.oracleText);
  const selfDeathPayoff = kind === 'sacrifice-death-engine' && /\bWhen this creature dies\b/i.test(q.oracleText);
  const familyKey = [kind, [...created].sort().join('+') || '-', [...(kind === 'token-multiplier' ? named : sacrificed)].sort().join('+') || (genericAmplifier ? 'any-token' : '-'), repeatable ? 'repeatable' : 'one-shot'].join('|');
  const doubling = kind === 'token-multiplier' && sentences(q.oracleText).some((x) => /\btwice that many\b|\btwice as many\b/i.test(x));
  return { specificResource, repeatable, genericAmplifier, selfDeathPayoff, doubling, familyKey };
}

function toParticipant(c: CollectionDiscoveryCard, role: Participant['role']): Participant {
  return { scryfallId: c.scryfallId, oracleId: c.oracleId, name: c.name, role, colorIdentity: c.colorIdentity, ownedUnassigned: c.ownedUnassigned, ownedTotal: c.ownedTotal, commanderLegal: c.commanderLegal };
}
