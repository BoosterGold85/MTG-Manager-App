// Experimental Discovery Score. A separate model: it does not alter production Upgrade Value or Brew Score.
// The weights are hypotheses to be validated, not established truth. Ownership, legality and mechanical validity are
// eligibility checks applied before scoring, never weights.
import type { Concept, ConceptKind } from './collectionDiscovery';

export const DISCOVERY_WEIGHTS = {
  complementarity: 0.2,
  emergence: 0.25,
  strategicUsefulness: 0.2,
  repeatability: 0.1,
  specificity: 0.1,
  resourceEfficiency: 0.1,
  creativity: 0.05,
} as const;
export type WeightKey = keyof typeof DISCOVERY_WEIGHTS;

/** The category a discovery is shown under. Chosen from mechanism, not popularity. */
export type Category = 'resource-engine' | 'repeatable-engine' | 'creative-combination' | 'hidden-gem' | 'generic';

export const CATEGORY_TEXT: Record<Category, string> = {
  'resource-engine': 'Resource engines',
  'repeatable-engine': 'Repeatable interactions',
  'creative-combination': 'Creative combinations',
  'hidden-gem': 'Hidden gems',
  generic: 'Generic compatibility',
};

/** The mechanism family of a concept, in the terms the brief asks for. */
export type Mechanism =
  | 'direct-synergy'
  | 'resource-amplification'
  | 'additive-bonus'
  | 'resource-conversion'
  | 'conditional-payoff'
  | 'repeatable-engine'
  | 'generic-compatibility';

export const MECHANISM_TEXT: Record<Mechanism, string> = {
  'direct-synergy': 'Direct synergy: the producer makes the exact resource the payoff uses',
  'resource-amplification': 'Resource amplification: a replacement or doubler multiplies what the producer makes',
  'resource-conversion': 'Resource conversion: a sacrifice turns a token into mana',
  'additive-bonus': 'Additive bonus: a fixed extra token, not a multiplier; a small, steady gain',
  'conditional-payoff': 'Conditional payoff: the card pays off only when it dies or is sacrificed',
  'repeatable-engine': 'Repeatable engine: an activated ability can run more than once',
  'generic-compatibility': 'Generic compatibility: any matching card would do; the pair is interchangeable',
};

export interface Ranked {
  concept: Concept;
  mechanism: Mechanism;
  category: Category;
  score: number;
  components: Record<WeightKey, number>;
  /** One sentence per component, so a reader can see why the score is what it is. */
  explanation: string[];
  familyKey: string;
}

export function mechanismOf(c: Concept): Mechanism {
  const f = c.flags;
  if (c.kind === 'artifact-mana-conversion') return 'resource-conversion';
  if (c.kind === 'token-multiplier') {
    if (!f.doubling) return 'additive-bonus';
    return f.genericAmplifier ? 'generic-compatibility' : 'resource-amplification';
  }
  if (c.kind === 'sacrifice-death-engine') {
    if (f.selfDeathPayoff) return 'conditional-payoff';
    return 'generic-compatibility';
  }
  if (c.kind === 'treasure-food-clue-sacrifice') return f.specificResource ? 'direct-synergy' : 'generic-compatibility';
  if (c.kind === 'blink-enter-engine') return f.repeatable ? 'repeatable-engine' : 'generic-compatibility';
  return 'generic-compatibility';
}

export function categoryOf(c: Concept, m: Mechanism): Category {
  if (m === 'resource-conversion' || m === 'resource-amplification' || m === 'direct-synergy') return 'resource-engine';
  if (m === 'additive-bonus') return 'generic';
  if (m === 'repeatable-engine') return 'repeatable-engine';
  if (m === 'conditional-payoff') return 'creative-combination';
  if (c.potentialCommanders.length && c.participants.every((p) => p.ownedUnassigned <= 1)) return 'hidden-gem';
  return 'generic';
}

/** Scores in [0, 1]. Each component states its reason. Deterministic: no randomness, no clock. */
export function scoreConcept(c: Concept): Ranked {
  const m = mechanismOf(c);
  const f = c.flags;
  const commanders = c.potentialCommanders.length;
  const components: Record<WeightKey, number> = {
    complementarity: m === 'generic-compatibility' ? 0.2 : m === 'additive-bonus' ? 0.5 : m === 'conditional-payoff' ? 0.7 : 1,
    emergence: 0.2, // two-card concepts do not emerge; three-card chains raise this (see chains.ts)
    strategicUsefulness: Math.min(1, commanders / 3) * 0.5 + (c.availableNow ? 0.5 : 0) * (m === 'additive-bonus' ? 0.5 : 1),
    repeatability: f.repeatable ? 1 : 0.3,
    specificity: f.specificResource || f.selfDeathPayoff ? 1 : f.genericAmplifier ? 0.4 : 0.2,
    resourceEfficiency: 0.5, // mana costs are not in the model; neutral until they are
    creativity: m === 'conditional-payoff' || m === 'resource-conversion' || m === 'repeatable-engine' ? 0.7 : 0.4,
  };
  const score = (Object.keys(DISCOVERY_WEIGHTS) as WeightKey[]).reduce((sum, k) => sum + DISCOVERY_WEIGHTS[k] * components[k], 0);
  const explanation = [
    `${MECHANISM_TEXT[m]}.`,
    f.specificResource ? 'The producer makes the resource the payoff uses.' : 'The resource is not matched exactly, so the pair is interchangeable.',
    commanders ? `${commanders} owned commander${commanders === 1 ? '' : 's'} fit this colour identity.` : 'No owned commander fits this colour identity.',
    c.availableNow ? 'Every participant has a copy not in a deck.' : 'At least one participant is already in a deck.',
  ];
  return { concept: c, mechanism: m, category: categoryOf(c, m), score: Math.round(score * 1000) / 1000, components, explanation, familyKey: f.familyKey };
}

/**
 * Deterministic ranking with diversification: at most `perFamily` results per family, at most `perCard` per card,
 * and a stable tie-break. Results beyond the caps are counted, not shown.
 */
export function rankAndDiversify(concepts: Concept[], opts: { perFamily?: number; perCard?: number; limit?: number } = {}) {
  const perFamily = opts.perFamily ?? 2;
  const perCard = opts.perCard ?? 3;
  const limit = opts.limit ?? 40;
  const scored = concepts
    .filter((c) => c.participants.every((p) => p.commanderLegal && p.ownedTotal > 0))
    .map(scoreConcept)
    .sort((a, b) => b.score - a.score || a.concept.id.localeCompare(b.concept.id, 'en'));
  const familyCount = new Map<string, number>();
  const cardCount = new Map<string, number>();
  const shown: Ranked[] = [];
  let skippedFamily = 0;
  let skippedCard = 0;
  for (const r of scored) {
    if (shown.length >= limit) break;
    if ((familyCount.get(r.familyKey) ?? 0) >= perFamily) { skippedFamily++; continue; }
    const ids = r.concept.participants.map((p) => p.oracleId);
    if (ids.some((id) => (cardCount.get(id) ?? 0) >= perCard)) { skippedCard++; continue; }
    familyCount.set(r.familyKey, (familyCount.get(r.familyKey) ?? 0) + 1);
    ids.forEach((id) => cardCount.set(id, (cardCount.get(id) ?? 0) + 1));
    shown.push(r);
  }
  return { shown, scoredCount: scored.length, skippedFamily, skippedCard };
}

export type { ConceptKind };
