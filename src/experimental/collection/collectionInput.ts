// Adapts saved collection state to Collection Discovery input. Read-only: it builds new objects and never writes.
import type { CollectionState } from '../../models/collection';
import { discoverCollectionReport, type CollectionDiscoveryCard, type Concept, type ConceptKind, type DiscoveryReport, type Evidence } from './collectionDiscovery';

export interface ExcludedRecord {
  scryfallId: string;
  name: string;
  ownedTotal: number;
  /** Why the record cannot be grouped or checked. Shown in coverage diagnostics; never silently dropped. */
  reason: 'missing metadata' | 'missing Oracle ID' | 'missing commander legality';
}

/** One entry per Oracle identity. Owned counts are summed across printings, as in deck availability. */
export function collectionDiscoveryCards(state: CollectionState): CollectionDiscoveryCard[] {
  return collectionDiscoveryInput(state).cards;
}

export function collectionDiscoveryInput(state: CollectionState): { cards: CollectionDiscoveryCard[]; excluded: ExcludedRecord[] } {
  const byOracle = new Map<string, CollectionDiscoveryCard>();
  const excluded: ExcludedRecord[] = [];
  for (const item of state.items) {
    if (item.quantityOwned <= 0) continue;
    const m = state.metadata[item.scryfallId];
    if (!m) {
      excluded.push({ scryfallId: item.scryfallId, name: '(unknown card)', ownedTotal: item.quantityOwned, reason: 'missing metadata' });
      continue;
    }
    if (!m.oracleId) excluded.push({ scryfallId: item.scryfallId, name: m.name, ownedTotal: item.quantityOwned, reason: 'missing Oracle ID' });
    if (m.oracleId && m.legalities?.commander !== 'legal') excluded.push({ scryfallId: item.scryfallId, name: m.name, ownedTotal: item.quantityOwned, reason: 'missing commander legality' });
    const key = m.oracleId || `name:${m.name}`;
    const existing = byOracle.get(key);
    if (existing) {
      existing.ownedUnassigned += item.quantityUnassigned;
      existing.ownedTotal += item.quantityOwned;
      continue;
    }
    byOracle.set(key, {
      scryfallId: item.scryfallId,
      oracleId: key,
      name: m.name,
      typeLine: m.typeLine || '',
      oracleText: m.oracleText || '',
      colorIdentity: m.colorIdentity || [],
      commanderLegal: m.legalities?.commander === 'legal',
      ownedUnassigned: item.quantityUnassigned,
      ownedTotal: item.quantityOwned,
    });
  }
  // Basic lands carry no interaction and are never listed as discovery participants.
  return { cards: [...byOracle.values()].filter((c) => !/\bBasic\b/.test(c.typeLine)), excluded };
}

export const DISCOVERY_UI_CAPS = { perKind: 8, perCard: 3 } as const;

export function collectionDiscoveryReport(state: CollectionState): DiscoveryReport {
  const deckOracleIds = (state.decks ?? []).flatMap((d) =>
    (d.entries ?? []).map((e) => {
      const m = state.metadata[e.scryfallId];
      return m ? m.oracleId || `name:${m.name}` : '';
    }),
  ).filter(Boolean);
  return discoverCollectionReport(collectionDiscoveryCards(state), { ...DISCOVERY_UI_CAPS, deckOracleIds });
}

export interface ConceptFilter {
  /** Show concepts whose required colours are all within these colours. Empty set means no colour filter. */
  colors: Set<string>;
  kind?: ConceptKind | '';
  evidence?: Evidence | '';
  /** Only concepts with this card (by name) as a participant. */
  cardName?: string;
}

export function filterConcepts(concepts: Concept[], f: ConceptFilter): Concept[] {
  return concepts.filter((c) => {
    if (f.colors.size && !c.requiredColors.every((x) => f.colors.has(x))) return false;
    if (f.kind && c.kind !== f.kind) return false;
    if (f.evidence && c.evidence !== f.evidence) return false;
    if (f.cardName && !c.participants.some((p) => p.name === f.cardName)) return false;
    return true;
  });
}
