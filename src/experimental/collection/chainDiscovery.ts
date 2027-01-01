// Turns engine-verified three-card chains into discovery entries for the panel: owned quantities, compatible
// commanders, sequence, resource changes, family grouping and limitations. Experimental; read-only.
import type { CollectionState } from '../../models/collection';
import { searchDeathConversion, searchTokenManaAmplification, type ChainCard, type ChainResult } from './chains';

export type ChainTheme = 'sacrifice' | 'tokens';
export const CHAIN_THEME_TEXT: Record<ChainTheme, string> = {
  sacrifice: 'Sacrifice and death triggers',
  tokens: 'Token mana',
};

export interface ChainEntry {
  id: string;
  family: string;
  familyTitle: string;
  theme: ChainTheme;
  cards: { role: 'source' | 'outlet' | 'modifier'; name: string; oracleId: string; scryfallId: string; ownedUnassigned: number }[];
  sequence: string[];
  produced: string[];
  consumed: string[];
  contribution: string[];
  evidence: 'engine-verified';
  limitation: string;
  availableNow: boolean;
  compatibleCommanders: { name: string; scryfallId: string }[];
}

export interface ChainFamily {
  family: string;
  title: string;
  members: ChainEntry[];
}

export interface ChainReport {
  chains: ChainEntry[];
  families: ChainFamily[];
  poolSize: number;
  evaluated: number;
  truncated: boolean;
}

const MODIFIER_KIND = (text: string) =>
  /twice that many/i.test(text) ? 'doubling' : /instead create one of each/i.test(text) ? 'one-of-each' : 'other';

const MODIFIER_TEXT: Record<string, string> = {
  doubling: 'doubles the tokens',
  'one-of-each': 'replaces a token with one Treasure, one Food and one Clue',
  other: 'changes the tokens',
};

function pool(state: CollectionState): { cards: ChainCard[]; ownedUnassigned: Map<string, number> } {
  const ownedUnassigned = new Map<string, number>();
  const byOracle = new Map<string, ChainCard>();
  for (const item of state.items) {
    const m = state.metadata[item.scryfallId];
    if (!m || !m.oracleId) continue;
    ownedUnassigned.set(m.oracleId, (ownedUnassigned.get(m.oracleId) ?? 0) + Math.max(0, item.quantityUnassigned));
    if (item.quantityOwned <= 0 || /\bBasic\b/.test(m.typeLine)) continue;
    if (m.legalities?.commander !== 'legal') continue;
    if (!byOracle.has(m.oracleId)) byOracle.set(m.oracleId, { name: m.name, oracleId: m.oracleId, scryfallId: item.scryfallId, metadata: m });
  }
  return { cards: [...byOracle.values()], ownedUnassigned };
}

function commandersFor(state: CollectionState, union: Set<string>): { name: string; scryfallId: string }[] {
  const seen = new Map<string, { name: string; scryfallId: string }>();
  for (const item of state.items) {
    const m = state.metadata[item.scryfallId];
    if (!m || !m.oracleId || item.quantityUnassigned < 1) continue;
    if (!/\bLegendary\b/.test(m.typeLine) || !/\bCreature\b/.test(m.typeLine)) continue;
    if (m.legalities?.commander !== 'legal') continue;
    const ci = new Set<string>(m.colorIdentity ?? []);
    if (![...union].every((c) => ci.has(c))) continue;
    if (!seen.has(m.oracleId)) seen.set(m.oracleId, { name: m.name, scryfallId: item.scryfallId });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

function limitationFor(template: ChainResult['template']): string {
  if (template === 'death-token-conversion') {
    return 'The source must die as the outlet sacrifices it, and all three cards must be on the battlefield at once. Mana empties at the end of the step. Only the first legal line is tested.';
  }
  return 'The maker needs its tap and mana cost and cannot tap the turn it enters. Mana empties at the end of the step. The line sacrifices up to four tokens and is finite: it repeats at most once per untap step.';
}

function entryFor(r: ChainResult, state: CollectionState, ownedUnassigned: Map<string, number>, cardsByOracle: Map<string, ChainCard>): ChainEntry {
  const modifier = r.roles.find((x) => x.role === 'modifier')!;
  const source = r.roles.find((x) => x.role === 'source')!;
  const outlet = r.roles.find((x) => x.role === 'outlet')!;
  const modKind = MODIFIER_KIND(cardsByOracle.get(modifier.oracleId)?.metadata.oracleText ?? '');
  const theme: ChainTheme = r.template === 'death-token-conversion' ? 'sacrifice' : 'tokens';
  const family = `${r.template}|${modKind}`;
  const familyTitle =
    r.template === 'death-token-conversion'
      ? `A creature or artifact dies into a Treasure, which ${MODIFIER_TEXT[modKind]}`
      : `A token maker feeds an outlet, and ${MODIFIER_TEXT[modKind]}`;
  const union = new Set<string>();
  for (const x of r.roles) for (const c of cardsByOracle.get(x.oracleId)?.metadata.colorIdentity ?? []) union.add(c);
  const sequence =
    r.template === 'death-token-conversion'
      ? [
          `Sacrifice ${source.name} to ${outlet.name} (it is an artifact or creature). The outlet adds {C}{C}.`,
          `${source.name} dies, so its death trigger creates a Treasure.`,
          `${modifier.name} ${MODIFIER_TEXT[modKind]}.`,
          `The resulting tokens are left on the battlefield. The line does not sacrifice them.`,
        ]
      : [
          `${source.name} makes a Treasure ({2}, {T}).`,
          `${modifier.name} ${MODIFIER_TEXT[modKind]}.`,
          `${outlet.name} sacrifices each artifact token for {C}{C}, up to four times.`,
        ];
  return {
    id: r.id,
    family,
    familyTitle,
    theme,
    cards: r.roles.map((x) => ({ ...x, ownedUnassigned: ownedUnassigned.get(x.oracleId) ?? 0 })),
    sequence,
    produced: Object.entries(r.result.tokens).map(([k, v]) => `${v} ${k}`),
    consumed: r.template === 'death-token-conversion' ? [source.name] : [],
    contribution: r.contribution,
    evidence: 'engine-verified',
    limitation: limitationFor(r.template),
    availableNow: r.roles.every((x) => (ownedUnassigned.get(x.oracleId) ?? 0) >= 1),
    compatibleCommanders: commandersFor(state, union),
  };
}

export function threeCardChains(state: CollectionState, options: { cap?: number } = {}): ChainReport {
  const { cards, ownedUnassigned } = pool(state);
  const byOracle = new Map(cards.map((c) => [c.oracleId, c]));
  const cap = options.cap ?? 2000;
  const a = searchDeathConversion(cards, cap);
  const b = searchTokenManaAmplification(cards, cap);
  const chains = [...a.results, ...b.results]
    .filter((r) => r.verdict === 'engine-verified')
    .map((r) => entryFor(r, state, ownedUnassigned, byOracle))
    .sort((x, y) => Number(y.availableNow) - Number(x.availableNow) || x.id.localeCompare(y.id, 'en'));
  const families = new Map<string, ChainFamily>();
  for (const c of chains) {
    const f = families.get(c.family) ?? { family: c.family, title: c.familyTitle, members: [] };
    f.members.push(c);
    families.set(c.family, f);
  }
  return {
    chains,
    families: [...families.values()],
    poolSize: cards.length,
    evaluated: a.evaluated + b.evaluated,
    truncated: a.truncated || b.truncated,
  };
}
