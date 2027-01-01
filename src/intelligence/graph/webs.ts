// Strategic webs: overlapping mechanical communities. A web is a connected set of cards joined by strong edges of one
// mechanical family (for example Food economy or artifact sacrifice). Cards may belong to several families, and those
// overlaps are the bridge cards. Families are explicit and reviewable; nothing is chosen by size or density alone.
import { isStrong, type CollectionGraph } from './graph';

export interface Family {
  id: string;
  label: string;
  /** Edge concepts that belong to this family (exact match). */
  concepts: string[];
}

/** Mechanical families. Each is a concept group, so a card's membership is explained by named concepts. */
export const FAMILIES: Family[] = [
  { id: 'food', label: 'Food economy (make Food, sacrifice Food)', concepts: ['token:Food', 'consume:Food', 'event:token-created:Food', 'event:sacrifice:Food', 'convert:food-to-life'] },
  { id: 'treasure', label: 'Treasure economy (make Treasure, spend or sacrifice it)', concepts: ['token:Treasure', 'consume:Treasure', 'event:token-created:Treasure', 'event:sacrifice:Treasure'] },
  { id: 'clue', label: 'Clue economy (make Clue, sacrifice Clue)', concepts: ['token:Clue', 'consume:Clue', 'event:token-created:Clue', 'event:sacrifice:Clue'] },
  { id: 'artifact-sacrifice', label: 'Artifact sacrifice (sacrifice artifacts for value or mana)', concepts: ['token:artifact', 'consume:artifact', 'event:token-created:artifact', 'event:sacrifice:artifact', 'convert:artifact-to-mana'] },
  { id: 'creature-sacrifice', label: 'Creature sacrifice (sacrifice creatures for value)', concepts: ['consume:creature', 'event:sacrifice:creature'] },
  { id: 'token-multiplication', label: 'Token multiplication (Doubling-style replacement effects)', concepts: ['multiplier:token'] },
  { id: 'copy-engine', label: 'Copy engines (copy triggered abilities)', concepts: ['copy:triggered-ability'] },
];

export interface Web {
  id: string;
  family: string;
  label: string;
  members: string[];
  internalEdges: number;
  /** Internal edges / all strong edges of this family touching a member. High means self-contained. */
  cohesion: number;
  /** Share of internal edges with a demonstrated direction and full weight (copy links are never counted as valid here). */
  validity: number;
  /** 'dense' when connections are spread across members; 'hub' when one card carries most edges (a star, not a community). */
  shape: 'dense' | 'hub';
  hubShare: number;
}

export interface WebReport {
  webs: Web[];
  /** Cards joining two or more valid, non-copy webs (dense, not copy-only), ranked by how many they join. */
  bridges: { key: string; name: string; webCount: number; families: string[]; strongEdges: number; copyHub: boolean }[];
  /** Cards with no strong edge in any family. */
  unconnected: number;
}

const MIN_WEB = 3;

export function discoverWebs(graph: CollectionGraph, families: Family[] = FAMILIES): WebReport {
  const strong = graph.edges.filter(isStrong);
  const webs: Web[] = [];
  const membership = new Map<string, Set<string>>();

  for (const fam of families) {
    const concepts = new Set(fam.concepts);
    const fe = strong.filter((e) => concepts.has(e.concept));
    // Union-find over this family's strong edges.
    const parent = new Map<string, string>();
    const find = (x: string): string => {
      let r = x;
      while (parent.get(r) !== r) r = parent.get(r)!;
      let y = x;
      while (parent.get(y) !== r) {
        const next = parent.get(y)!;
        parent.set(y, r);
        y = next;
      }
      return r;
    };
    for (const e of fe) {
      for (const k of [e.from, e.to]) if (!parent.has(k)) parent.set(k, k);
      const a = find(e.from), b = find(e.to);
      if (a !== b) parent.set(a, b);
    }
    const groups = new Map<string, string[]>();
    for (const k of parent.keys()) {
      const r = find(k);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r)!.push(k);
    }
    let idx = 0;
    for (const members of groups.values()) {
      if (members.length < MIN_WEB) continue;
      members.sort();
      const set = new Set(members);
      let internal = 0, touching = 0, validInternal = 0;
      const internalDegree = new Map<string, number>();
      for (const e of fe) {
        const a = set.has(e.from), b = set.has(e.to);
        if (a || b) touching++;
        if (a && b) {
          internal++;
          internalDegree.set(e.from, (internalDegree.get(e.from) ?? 0) + 1);
          internalDegree.set(e.to, (internalDegree.get(e.to) ?? 0) + 1);
          if (e.type !== 'copy-indirect' && e.weight >= 0.8) validInternal++;
        }
      }
      const hubShare = internal ? Math.max(0, ...internalDegree.values()) / internal : 0;
      const id = `${fam.id}-${String(idx++).padStart(2, '0')}`;
      webs.push({ id, family: fam.id, label: fam.label, members, internalEdges: internal, cohesion: touching ? internal / touching : 0, validity: internal ? validInternal / internal : 0, shape: hubShare > 0.3 ? 'hub' : 'dense', hubShare });
      for (const m of members) {
        if (!membership.has(m)) membership.set(m, new Set());
        membership.get(m)!.add(id);
      }
    }
  }
  webs.sort((a, b) => b.members.length - a.members.length || a.id.localeCompare(b.id, 'en'));

  const degree = new Map<string, number>();
  for (const e of strong) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  const webById = new Map(webs.map((w) => [w.id, w]));
  const bridges: WebReport['bridges'] = [];
  for (const [key, ws] of membership) {
    const valid = [...ws].map((id) => webById.get(id)!).filter((w) => w.family !== 'copy-engine' && w.shape === 'dense' && w.validity >= 0.5);
    if (valid.length < 2) continue;
    bridges.push({ key, name: graph.nodes.get(key)?.name ?? key, webCount: valid.length, families: valid.map((w) => w.family).sort(), strongEdges: degree.get(key) ?? 0, copyHub: ws.has([...ws].find((w) => w.startsWith('copy-engine')) ?? '') });
  }
  bridges.sort((a, b) => b.webCount - a.webCount || b.strongEdges - a.strongEdges || a.key.localeCompare(b.key, 'en'));
  const unconnected = [...graph.nodes.keys()].filter((k) => (degree.get(k) ?? 0) === 0).length;
  return { webs, bridges, unconnected };
}
