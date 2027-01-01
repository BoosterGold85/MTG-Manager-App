// Deck fingerprint: a mechanical profile of a deck built from its actual cards and their strong relationships.
// Separates the commander's intended strategy from the strategy the deck expresses. Read-only.
import type { CardMetadata, CollectionState } from '../../models/collection';
import type { Deck } from '../../models/deck';
import { extractCardFacts } from '../../synergy/facts';
import { isStrong, keyOf, type CollectionGraph, type Edge } from './graph';
import { discoverWebs, FAMILIES, type WebReport } from './webs';
import { type Dimension } from './lattice';

export interface DeckFingerprint {
  deck: string;
  commander: { name: string; intendedDimensions: Dimension[]; intendedConcepts: string[] };
  cards: { key: string; name: string; copies: number }[];
  missingMetadata: string[];
  dimensionProfile: Partial<Record<Dimension, number>>;
  /** Families ranked by how many deck cards sit in a valid web of that family. */
  families: { family: string; label: string; cards: number; webs: number }[];
  primaryFamily: string | null;
  secondaryFamilies: string[];
  /** Commander intent vs. expressed strategy: overlap of their family sets (0 = none, 1 = identical). */
  commanderAlignment: number;
  engines: { family: string; from: string; to: string; because: string; repeatable: boolean }[];
  /** Two-card cycles with a repeatable side: candidates for a loop, not verified. */
  potentialLoops: { a: string; b: string; because: string }[];
  resources: Record<string, { producers: string[]; consumers: string[]; unsatisfiedConsumers: string[]; unusedOutputs: string[] }>;
  functions: { ramp: number; draw: number; interaction: number; protection: number; winConditions: string[] };
  /** Share of deck cards that have a strong relationship to the commander. */
  commanderDependency: number;
  bridges: { name: string; families: string[] }[];
  /** Concepts shared by three or more deck cards: possible redundancy. */
  redundantConcepts: { concept: string; count: number }[];
  limitations: string[];
}

const RESOURCE_FAMILY: Record<string, string> = { Food: 'food', Treasure: 'treasure', Clue: 'clue', artifact: 'artifact-sacrifice', creature: 'creature-sacrifice' };

/** Cards in a deck, resolved to oracle identities. Unresolvable entries are reported, never silently dropped. */
export function deckCards(state: CollectionState, deck: Deck): { keys: Map<string, { name: string; copies: number; meta: CardMetadata }>; missing: string[] } {
  const keys = new Map<string, { name: string; copies: number; meta: CardMetadata }>();
  const missing: string[] = [];
  const add = (scryfallId: string, copies: number, name: string) => {
    const meta = state.metadata[scryfallId];
    if (!meta) {
      missing.push(name);
      return;
    }
    const k = keyOf(meta);
    const prev = keys.get(k);
    keys.set(k, { name: meta.name, copies: (prev?.copies ?? 0) + copies, meta });
  };
  for (const e of deck.entries ?? []) {
    if ((e.board ?? 'main') !== 'main') continue;
    add(e.scryfallId, e.quantity ?? 1, e.name);
  }
  return { keys, missing };
}

export function fingerprintDeck(graph: CollectionGraph, state: CollectionState, deck: Deck, webs?: WebReport): DeckFingerprint {
  const { keys, missing } = deckCards(state, deck);
  const commanderMeta = state.metadata[deck.commanders[0]?.scryfallId ?? ''];
  const commanderKey = commanderMeta ? keyOf(commanderMeta) : '';
  const deckKeys = new Set(keys.keys());
  const report = webs ?? discoverWebs(graph);
  const strong = graph.edges.filter(isStrong);
  const inDeck = (e: Edge) => deckKeys.has(e.from) && deckKeys.has(e.to);

  // Dimensions and functions from the lattice and structural facts.
  const dimensionProfile: Partial<Record<Dimension, number>> = {};
  let ramp = 0, draw = 0, interaction = 0, protection = 0;
  const winConditions: string[] = [];
  for (const [k, v] of keys) {
    const n = graph.nodes.get(k);
    if (!n) continue;
    for (const d of n.dimensions) dimensionProfile[d] = (dimensionProfile[d] ?? 0) + 1;
    const facts = extractCardFacts(v.meta as CardMetadata & { colors?: never });
    if (facts.faces.some((f) => f.addsMana.length || f.searchesLibrary.length)) ramp++;
    if (facts.faces.some((f) => f.drawsCards || f.cardDrawEffects.length)) draw++;
    if (facts.faces.some((f) => f.removal.length || f.answers.length)) interaction++;
    if (/\b(hexproof|indestructible|protection from|ward)\b/i.test(v.meta.oracleText ?? '')) protection++;
    if (n.dimensions.includes('win-condition')) winConditions.push(v.name);
  }

  // Families: how many deck cards sit in valid webs of each family.
  const familyCards = new Map<string, Set<string>>();
  const familyWebs = new Map<string, number>();
  for (const w of report.webs) {
    if (w.family === 'copy-engine' || w.shape !== 'dense' || w.validity < 0.5) continue;
    const hits = w.members.filter((m) => deckKeys.has(m));
    if (!hits.length) continue;
    familyWebs.set(w.family, (familyWebs.get(w.family) ?? 0) + 1);
    if (!familyCards.has(w.family)) familyCards.set(w.family, new Set());
    for (const h of hits) familyCards.get(w.family)!.add(h);
  }
  const families = [...familyCards.entries()]
    .map(([family, set]) => ({ family, label: FAMILIES.find((f) => f.id === family)?.label ?? family, cards: set.size, webs: familyWebs.get(family) ?? 0 }))
    .sort((a, b) => b.cards - a.cards || a.family.localeCompare(b.family, 'en'));
  const primaryFamily = families[0]?.family ?? null;
  const secondaryFamilies = families.slice(1, 3).map((f) => f.family);

  // Commander intent: the families the commander itself touches. Alignment compares it with the deck's families.
  const cmdFamilies = new Set<string>();
  if (commanderKey) {
    for (const i of [...(graph.out.get(commanderKey) ?? []), ...(graph.in.get(commanderKey) ?? [])]) {
      const fam = FAMILIES.find((f) => f.concepts.includes(graph.edges[i].concept));
      if (fam && isStrong(graph.edges[i])) cmdFamilies.add(fam.id);
    }
  }
  const deckFamilySet = new Set(families.map((f) => f.family));
  const union = new Set([...cmdFamilies, ...deckFamilySet]);
  const commanderAlignment = union.size ? [...cmdFamilies].filter((f) => deckFamilySet.has(f)).length / union.size : 0;

  // Engines: strong edges inside the deck, grouped by family.
  const engines = strong.filter(inDeck).map((e) => ({
    family: FAMILIES.find((f) => f.concepts.includes(e.concept))?.id ?? e.type,
    from: graph.nodes.get(e.from)!.name,
    to: graph.nodes.get(e.to)!.name,
    because: e.because,
    repeatable: e.repeatable,
  }));

  // Potential loops: A→B and B→A both strong within the deck, with a repeatable side.
  const pair = new Map<string, Edge[]>();
  for (const e of strong.filter(inDeck)) {
    const k = [e.from, e.to].sort().join('|');
    if (!pair.has(k)) pair.set(k, []);
    pair.get(k)!.push(e);
  }
  const potentialLoops: DeckFingerprint['potentialLoops'] = [];
  for (const [k, es] of pair) {
    const dirs = new Set(es.map((e) => `${e.from}>${e.to}`));
    const [a, b] = k.split('|');
    if (dirs.size >= 2 && es.some((e) => e.repeatable)) potentialLoops.push({ a: graph.nodes.get(a)!.name, b: graph.nodes.get(b)!.name, because: 'Both cards feed each other; one side repeats. Not verified.' });
  }

  // Resource balance per resource: who makes it, who consumes it, what is left unused.
  const resources: DeckFingerprint['resources'] = {};
  for (const res of Object.keys(RESOURCE_FAMILY)) {
    const producers: string[] = [], consumers: string[] = [];
    for (const [k, v] of keys) {
      const n = graph.nodes.get(k);
      if (!n) continue;
      // Creatures and artifacts are permanents: every such card in the deck supplies them, not only tokens.
      const supplies = res === 'creature' ? /\bCreature\b/.test(v.meta.typeLine ?? '')
        : res === 'artifact' ? /\bArtifact\b/.test(v.meta.typeLine ?? '') || n.concepts.includes('token:artifact')
        : n.concepts.includes(`token:${res}`);
      if (supplies) producers.push(v.name);
      if (n.concepts.includes(`consume:${res}`)) consumers.push(v.name);
    }
    if (!producers.length && !consumers.length) continue;
    const unsatisfiedConsumers = producers.length ? [] : consumers;
    const unusedOutputs = consumers.length ? [] : producers;
    resources[res] = { producers, consumers, unsatisfiedConsumers, unusedOutputs };
  }

  // Commander dependency: deck cards with a strong relationship to the commander.
  const linked = [...deckKeys].filter((k) => k !== commanderKey && strong.some((e) => (e.from === k && e.to === commanderKey) || (e.to === k && e.from === commanderKey))).length;
  const nonCommander = [...deckKeys].filter((k) => k !== commanderKey).length;

  const bridges = report.bridges.filter((b) => deckKeys.has(b.key)).map((b) => ({ name: b.name, families: b.families }));

  const conceptCounts = new Map<string, number>();
  for (const k of deckKeys) for (const c of graph.nodes.get(k)?.concepts ?? []) conceptCounts.set(c, (conceptCounts.get(c) ?? 0) + 1);
  const redundantConcepts = [...conceptCounts.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([concept, count]) => ({ concept, count }));

  return {
    deck: deck.name,
    commander: { name: commanderMeta?.name ?? 'unknown', intendedDimensions: commanderMeta ? graph.nodes.get(commanderKey)?.dimensions ?? [] : [], intendedConcepts: commanderMeta ? graph.nodes.get(commanderKey)?.concepts ?? [] : [] },
    cards: [...keys.entries()].map(([key, v]) => ({ key, name: v.name, copies: v.copies })),
    missingMetadata: missing,
    dimensionProfile,
    families,
    primaryFamily,
    secondaryFamilies,
    commanderAlignment,
    engines: engines.sort((a, b) => a.family.localeCompare(b.family, 'en')),
    potentialLoops,
    resources,
    functions: { ramp, draw, interaction, protection, winConditions },
    commanderDependency: nonCommander ? linked / nonCommander : 0,
    bridges,
    redundantConcepts,
    limitations: [
      'Fingerprint is built from text-derived classifications; pattern-level edges are not engine-verified.',
      `${keys.size} distinct cards in the deck; ${missing.length} entries had no metadata and are excluded.`,
      'Unsatisfied-consumer and unused-output checks consider only cards in this deck, not the rest of the collection.',
    ],
  };
}
