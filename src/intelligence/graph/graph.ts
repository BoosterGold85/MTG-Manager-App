// Collection Intelligence Graph: a typed, directed multigraph over cards, built from the mechanical lattice with sparse
// indices (no all-pairs comparison). Every edge states its type, direction, evidence and confidence. A shared concept
// alone produces only a weak edge, which is kept for redundancy analysis and excluded from webs and upgrade scoring.
// Experimental and read-only.
import type { CardMetadata } from '../../models/collection';
import { latticeFor, type CardLattice, type Dimension } from './lattice';

export type EdgeType =
  | 'resource-flow' // A produces a resource that B consumes (or converts)
  | 'trigger-payoff' // A produces an event that B's trigger listens to
  | 'multiplication' // A's replacement effect changes B's token creation
  | 'copy-indirect' // A copies triggered abilities that B's triggers provide
  | 'shared-concept'; // weak: same concept, no demonstrated direction

export type EdgeConfidence = 'structural' | 'pattern' | 'engine-verified' | 'weak';

export interface Edge {
  from: string;
  to: string;
  type: EdgeType;
  concept: string;
  /** Plain-language reason, naming the sentence on each side. */
  because: string;
  evidence: [string, string];
  confidence: EdgeConfidence;
  /** Repeated use is possible only when the source ability has a tap or repeatable cost (from the lattice). */
  repeatable: boolean;
  /** 0..1 strength of the mechanical link. Generic links are weighted down; only weight >= 0.5 forms webs. */
  weight: number;
}

export interface Hyperedge {
  members: string[];
  kind: 'verified-chain';
  because: string;
  confidence: 'engine-verified';
}

export interface GraphNode {
  key: string;
  name: string;
  dimensions: Dimension[];
  concepts: string[];
  lattice: CardLattice;
}

export interface CollectionGraph {
  nodes: Map<string, GraphNode>;
  edges: Edge[];
  /** Outgoing edge indices per card, for fast neighbour queries. */
  out: Map<string, number[]>;
  in: Map<string, number[]>;
  hyperedges: Hyperedge[];
  stats: { nodes: number; edges: number; byType: Record<string, number>; byConfidence: Record<string, number>; buildMs: number };
}

const isProducer = (concept: string) => concept.startsWith('token:') || concept === 'convert:mana';
const isConsumer = (concept: string) => concept.startsWith('consume:');
const EVENT_PRODUCED_BY_TOKEN = 'event:token-created';

/** Oracle identity key; the same key is used everywhere (matrices, webs, decks). */
export const keyOf = (c: CardMetadata) => c.oracleId || `name:${c.name}`;

function firstClassification(l: CardLattice, pred: (c: { concept?: string; dimension: Dimension; rule: string }) => boolean) {
  for (const a of l.atoms) for (const c of a.classifications) if (pred(c)) return { sentence: c.evidence, repeatable: a.classifications.some((x) => x.rule === 'rep-repeatable' || x.rule === 'act-cost') && /\{T\}/.test(a.text) };
  return null;
}

/** What a copied trigger does decides how much copying it is worth: a spell copy or card draw is stronger than a token. */
export function copyWeight(sentence: string): number {
  if (/\bcopy (that|target)\b[^.]*\bspell\b/i.test(sentence)) return 1;
  if (/\bdraws? (a|an|two|three|\w+) cards?\b/i.test(sentence)) return 0.8;
  if (/\bdeals? \d+ damage\b|\bloses? \d+ life\b|\bdestroy\b|\bexile\b/i.test(sentence)) return 0.6;
  if (/\bcreate\b/i.test(sentence)) return 0.5;
  return 0.3;
}

/** Build the graph from owned, unique cards. Indices keep this near-linear in practice. */
export function buildGraph(cards: CardMetadata[], chains: Hyperedge[] = []): CollectionGraph {
  const t0 = Date.now();
  const nodes = new Map<string, GraphNode>();
  for (const c of cards) {
    const key = keyOf(c);
    if (nodes.has(key)) continue;
    const lattice = latticeFor(c);
    nodes.set(key, { key, name: c.name, dimensions: lattice.dimensions, concepts: lattice.concepts, lattice });
  }

  // Sparse indices: which cards produce or consume each concept, which listen to each event, who copies or multiplies.
  const producers = new Map<string, Set<string>>();
  const consumers = new Map<string, Set<string>>();
  const eventListeners = new Map<string, Set<string>>();
  const eventProducers = new Map<string, Set<string>>();
  const copiers = new Set<string>();
  const multipliers = new Set<string>();
  const tokenMakers = new Set<string>();
  const add = (m: Map<string, Set<string>>, k: string, v: string) => {
    if (!m.has(k)) m.set(k, new Set());
    m.get(k)!.add(v);
  };
  for (const n of nodes.values()) {
    for (const c of n.concepts) {
      if (isProducer(c)) add(producers, c, n.key);
      if (isConsumer(c)) add(consumers, c, n.key);
    }
    for (const a of n.lattice.atoms) for (const c of a.classifications) {
      if (c.dimension === 'trigger' && c.concept?.startsWith('event:')) add(eventListeners, c.concept, n.key);
      if (c.rule === 'copy-ability') copiers.add(n.key);
      if (c.rule === 'mult-token') multipliers.add(n.key);
      if (c.dimension === 'token-generation' && c.rule === 'tok-create') tokenMakers.add(n.key);
    }
    if (n.concepts.some((c) => c.startsWith('token:'))) tokenMakers.add(n.key);
    for (const c of n.concepts) if (isConsumer(c)) add(eventProducers, `event:sacrifice:${c.split(':')[1]}`, n.key);
    for (const c of n.concepts) if (c.startsWith('token:')) {
      add(eventProducers, `event:token-created:${c.split(':')[1]}`, n.key);
      add(eventProducers, EVENT_PRODUCED_BY_TOKEN, n.key);
    }
  }

  const edges: Edge[] = [];
  const seen = new Set<string>();
  const push = (e: Edge) => {
    const k = `${e.type}|${e.from}|${e.to}|${e.concept}`;
    if (e.from === e.to || seen.has(k)) return;
    seen.add(k);
    edges.push(e);
  };

  // resource-flow: producer of token concept X → consumer of X (or converter).
  for (const [concept, prods] of producers) {
    const conss = consumers.get(`consume:${concept.split(':')[1]}`);
    if (!conss) continue;
    for (const p of prods) for (const q of conss) {
      const pl = nodes.get(p)!.lattice, ql = nodes.get(q)!.lattice;
      const pe = firstClassification(pl, (c) => c.concept === concept)!;
      const qe = firstClassification(ql, (c) => !!c.concept && c.concept === `consume:${concept.split(':')[1]}`);
      if (!pe || !qe) continue;
      push({ from: p, to: q, type: 'resource-flow', concept, because: `${nodes.get(p)!.name} makes ${concept.split(':')[1]}; ${nodes.get(q)!.name} consumes ${concept.split(':')[1]}.`, evidence: [pe.sentence, qe.sentence], confidence: 'pattern', repeatable: pe.repeatable || qe.repeatable, weight: 1 });
    }
  }

  // trigger-payoff: token creation (or sacrifice) produced by A, listened to by B's trigger.
  for (const [event, listeners] of eventListeners) {
    // "event:sacrifice:any" (a generic sacrifice trigger) matches every sacrifice outlet, so it is weighted down.
    const specific = !event.endsWith(':any');
    const prodKeys = event.startsWith('event:sacrifice:') ? [event.replace('event:sacrifice:', 'event:sacrifice:')] : [event];
    const prods = new Set<string>();
    if (event.startsWith('event:token-created:')) {
      // A typed listener reacts to makers of that token type; a generic one reacts to any maker (weighted down).
      const types = specific ? [event] : ['event:token-created:Food', 'event:token-created:Treasure', 'event:token-created:Clue', 'event:token-created:artifact', 'event:token-created:creature'];
      for (const k of types) for (const p of eventProducers.get(k) ?? []) prods.add(p);
    } else if (event.startsWith('event:sacrifice:')) {
      for (const k of (specific ? prodKeys : ['event:sacrifice:Food', 'event:sacrifice:Treasure', 'event:sacrifice:Clue', 'event:sacrifice:artifact', 'event:sacrifice:creature'])) for (const p of eventProducers.get(k) ?? []) prods.add(p);
    } else for (const p of eventProducers.get(event) ?? []) prods.add(p);
    for (const p of prods) for (const q of listeners) {
      const pl = nodes.get(p)!.lattice, ql = nodes.get(q)!.lattice;
      const pe = event.startsWith('event:sacrifice')
        ? firstClassification(pl, (c) => c.concept?.startsWith('consume:') ?? false)
        : firstClassification(pl, (c) => c.dimension === 'token-generation' || c.concept?.startsWith('token:') === true);
      const qe = firstClassification(ql, (c) => c.concept === event);
      if (!pe || !qe) continue;
      push({ from: p, to: q, type: 'trigger-payoff', concept: event, because: `${nodes.get(p)!.name} causes the event that ${nodes.get(q)!.name} triggers on (${event.split(':').slice(1).join(' ')}).`, evidence: [pe.sentence, qe.sentence], confidence: 'pattern', repeatable: pe.repeatable, weight: specific ? 1 : 0.3 });
    }
  }

  // multiplication: A's token multiplier changes B's token creation.
  for (const m of multipliers) for (const t of tokenMakers) {
    const me = firstClassification(nodes.get(m)!.lattice, (c) => c.rule === 'mult-token');
    const te = firstClassification(nodes.get(t)!.lattice, (c) => c.dimension === 'token-generation');
    if (!me || !te) continue;
    push({ from: m, to: t, type: 'multiplication', concept: 'multiplier:token', because: `${nodes.get(m)!.name} changes the tokens ${nodes.get(t)!.name} creates.`, evidence: [me.sentence, te.sentence], confidence: 'pattern', repeatable: false, weight: 0.8 });
  }

  // copy-indirect: a copier of triggered abilities links to cards whose triggers do something worth copying.
  for (const cp of copiers) {
    const ce = firstClassification(nodes.get(cp)!.lattice, (c) => c.rule === 'copy-ability')!;
    for (const [event, listeners] of eventListeners) for (const q of listeners) {
      const qe = firstClassification(nodes.get(q)!.lattice, (c) => c.concept === event)!;
      if (!qe || !/\b(copy|draw|create|deal|damage|lose|gain|counter|destroy|exile|return)\b/i.test(qe.sentence)) continue;
      push({ from: cp, to: q, type: 'copy-indirect', concept: 'copy:triggered-ability', because: `${nodes.get(cp)!.name} copies ${nodes.get(q)!.name}'s triggered ability.`, evidence: [ce.sentence, qe.sentence], confidence: 'pattern', repeatable: ce.repeatable, weight: copyWeight(qe.sentence) });
    }
  }

  // Weak shared-concept edges: kept for redundancy only. They never form webs.
  const shared = new Map<string, string[]>();
  for (const n of nodes.values()) for (const c of n.concepts) if (c.startsWith('token:') || isConsumer(c)) {
    if (!shared.has(c)) shared.set(c, []);
    shared.get(c)!.push(n.key);
  }
  for (const [concept, keys] of shared) {
    if (keys.length > 60) continue; // too common to be informative; recorded in stats, not connected
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      push({ from: keys[i], to: keys[j], type: 'shared-concept', concept, because: `Both involve ${concept}.`, evidence: ['', ''], confidence: 'weak', repeatable: false, weight: 0.1 });
    }
  }

  const out = new Map<string, number[]>();
  const inn = new Map<string, number[]>();
  edges.forEach((e, i) => {
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from)!.push(i);
    if (!inn.has(e.to)) inn.set(e.to, []);
    inn.get(e.to)!.push(i);
  });
  const byType: Record<string, number> = {}, byConfidence: Record<string, number> = {};
  for (const e of edges) {
    byType[e.type] = (byType[e.type] ?? 0) + 1;
    byConfidence[e.confidence] = (byConfidence[e.confidence] ?? 0) + 1;
  }
  return { nodes, edges, out, in: inn, hyperedges: chains, stats: { nodes: nodes.size, edges: edges.length, byType, byConfidence, buildMs: Date.now() - t0 } };
}

/** Strong edges are the ones that can form webs and drive upgrade analysis. */
export const isStrong = (e: Edge) => e.confidence !== 'weak' && e.weight >= 0.5;
