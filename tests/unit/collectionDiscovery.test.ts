import { describe, expect, it } from 'vitest';
import { discoverCollection, type CollectionDiscoveryCard } from '../../src/experimental/collection/collectionDiscovery';

const card = (over: Partial<CollectionDiscoveryCard> & { name: string; scryfallId: string }): CollectionDiscoveryCard => ({
  oracleId: `oracle-${over.scryfallId}`,
  typeLine: 'Creature — Human',
  oracleText: '',
  colorIdentity: [],
  commanderLegal: true,
  ownedUnassigned: 1,
  ownedTotal: 1,
  ...over,
});

// Oracle texts (abridged to the relevant lines; wording from Scryfall).
const BILL = card({ name: 'Bill the Pony', scryfallId: 'bill', typeLine: 'Legendary Creature — Horse', colorIdentity: ['W'],
  oracleText: 'When Bill the Pony enters, create two Food tokens.\nSacrifice a Food: Until end of turn, target creature you control assigns combat damage equal to its toughness rather than its power.' });
const CARROT = card({ name: 'Carrot Cake', scryfallId: 'carrot', typeLine: 'Artifact — Food', colorIdentity: ['W'],
  oracleText: 'When this artifact enters and when you sacrifice it, create a 1/1 white Rabbit creature token and scry 1.' });
const PLUNDERER = card({ name: 'Pitiless Plunderer', scryfallId: 'plund', typeLine: 'Creature — Human Pirate', colorIdentity: ['B'],
  oracleText: 'Whenever another creature you control dies, create a Treasure token.' });
const CROOK = card({ name: 'Common Crook', scryfallId: 'crook', typeLine: 'Creature — Human Rogue Villain', colorIdentity: ['B'],
  oracleText: 'When this creature dies, create a Treasure token.' });
const DISPUTE = card({ name: 'Deadly Dispute', scryfallId: 'dispute', typeLine: 'Instant', colorIdentity: ['B'],
  oracleText: 'As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards and create a Treasure token.' });
const MANUFACTOR = card({ name: 'Academy Manufactor', scryfallId: 'mfr', typeLine: 'Artifact Creature — Assembly-Worker', colorIdentity: [],
  oracleText: 'If you would create a Clue, Food, or Treasure token, instead create one of each.' });
const SUNBORN = card({ name: 'Exalted Sunborn', scryfallId: 'sunborn', typeLine: 'Creature — Angel', colorIdentity: ['W'],
  oracleText: 'If one or more tokens would be created under your control, twice that many of those tokens are created instead.' });
const IRONWORKS = card({ name: 'Krark-Clan Ironworks', scryfallId: 'kc', typeLine: 'Artifact', colorIdentity: [],
  oracleText: 'Sacrifice an artifact: Add {C}{C}.' });
const LEGENDARY_WHITE = card({ name: 'Elanor', scryfallId: 'elanor', typeLine: 'Legendary Creature — Hobbit', colorIdentity: ['W'], oracleText: '' });

describe('Collection Discovery: separate scope with owned, legal, identity checks', () => {
  it('pairs a Food producer with a sacrifice payoff and reports the combined colour identity', () => {
    const out = discoverCollection([BILL, CARROT, PLUNDERER]);
    const food = out.find((c) => c.kind === 'treasure-food-clue-sacrifice');
    expect(food).toBeDefined();
    expect(food!.participants.map((p) => p.name)).toEqual(['Bill the Pony', 'Pitiless Plunderer']);
    // Bill's Food is a token from a white card; Plunderer's payoff is black; combined identity is B and W.
    expect(food!.requiredColors).toEqual(['B', 'W']);
  });

  it('is available only when both participants have an unassigned physical copy', () => {
    const inDeck = { ...PLUNDERER, ownedUnassigned: 0 };
    const out = discoverCollection([BILL, inDeck]);
    const food = out.find((c) => c.kind === 'treasure-food-clue-sacrifice');
    expect(food).toBeDefined();
    expect(food!.availableNow).toBe(false);
  });

  it('excludes cards that are not commander legal', () => {
    const illegal = { ...PLUNDERER, commanderLegal: false };
    const out = discoverCollection([BILL, illegal]);
    expect(out.some((c) => c.participants.some((p) => p.name === 'Pitiless Plunderer'))).toBe(false);
  });

  it('negative control: a card that only makes Food, with no payoff, is not paired', () => {
    const out = discoverCollection([BILL, card({ name: 'Plain Food Maker', scryfallId: 'plain', typeLine: 'Creature', colorIdentity: ['W'], oracleText: 'When this creature enters, create a Food token.' })]);
    expect(out.filter((c) => c.kind === 'treasure-food-clue-sacrifice')).toHaveLength(0);
  });

  it('lists only legendary creatures whose identity contains the required colours as potential commanders', () => {
    const out = discoverCollection([BILL, CARROT, PLUNDERER, LEGENDARY_WHITE]);
    const food = out.find((c) => c.kind === 'treasure-food-clue-sacrifice')!;
    // Required identity B+W: no owned legendary creature in both colours, so no commander is listed.
    expect(food.potentialCommanders).toEqual([]);
    const WHITE_PAYOFF = card({ name: 'White Payoff', scryfallId: 'wp', typeLine: 'Enchantment', colorIdentity: ['W'], oracleText: 'Whenever you sacrifice a Food, you gain 1 life.' });
    const sameColour = discoverCollection([BILL, WHITE_PAYOFF, LEGENDARY_WHITE]).find((c) => c.kind === 'treasure-food-clue-sacrifice')!;
    expect(sameColour.potentialCommanders.map((c) => c.name)).toEqual(['Bill the Pony', 'Elanor']);
  });

  it('marks everything text-matched; no concept is engine-verified without a demonstrated outcome', () => {
    const out = discoverCollection([BILL, CARROT, PLUNDERER, DISPUTE, CROOK, MANUFACTOR, SUNBORN, IRONWORKS]);
    expect(out.length).toBeGreaterThan(0);
    for (const c of out) expect(c.evidence).toBe('text-matched');
  });

  it('caps each card to a bounded number of concepts so common pairings do not flood the result', () => {
    const many = [BILL, CARROT, PLUNDERER, CROOK, DISPUTE, MANUFACTOR, SUNBORN, IRONWORKS];
    const out = discoverCollection(many, { perKind: 3, perCard: 2 });
    const use = new Map<string, number>();
    for (const c of out) for (const p of c.participants) use.set(p.scryfallId, (use.get(p.scryfallId) ?? 0) + 1);
    for (const n of use.values()) expect(n).toBeLessThanOrEqual(2);
  });

  it('negative control: sacrifice-mana producers are not paired with unrelated artifacts', () => {
    const out = discoverCollection([IRONWORKS, card({ name: 'Plain Artifact', scryfallId: 'pa', typeLine: 'Artifact', colorIdentity: [], oracleText: 'Equipped creature gets +1/+1.' })]);
    expect(out.filter((c) => c.kind === 'artifact-mana-conversion')).toHaveLength(0);
  });

  it('negative control: reminder text on a token is not an ability of the card', () => {
    const DISPUTE_REMINDER = card({ name: 'Deadly Dispute', scryfallId: 'dd2', typeLine: 'Instant', colorIdentity: ['B'],
      oracleText: 'As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards and create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")' });
    // Dispute makes Treasure (a legitimate producer), but it must not be read as a sacrifice-for-mana consumer.
    const out = discoverCollection([IRONWORKS, DISPUTE_REMINDER]);
    expect(out.filter((c) => c.kind === 'artifact-mana-conversion' && c.participants.some((p) => p.role === 'consumer' && p.name === 'Deadly Dispute'))).toHaveLength(0);
  });

  it('negative control: two printings of one Oracle identity never pair with each other', () => {
    const printingA = { ...PLUNDERER, scryfallId: 'plund-a', oracleId: 'same-oracle' };
    const printingB = { ...CROOK, scryfallId: 'plund-b', oracleId: 'same-oracle', name: 'Pitiless Plunderer', oracleText: 'Whenever another creature you control dies, create a Treasure token.' };
    const out = discoverCollection([DISPUTE, printingA, printingB]);
    expect(out.some((c) => c.participants[0].oracleId === c.participants[1].oracleId)).toBe(false);
  });

  it('flags a participant already in a deck instead of presenting it as free', () => {
    const out = discoverCollection([BILL, PLUNDERER], { deckOracleIds: [PLUNDERER.oracleId] });
    const food = out.find((c) => c.kind === 'treasure-food-clue-sacrifice')!;
    expect(food.alreadyInDeck).toEqual(['Pitiless Plunderer']);
  });

  it('per-card cap holds across printings of the same Oracle identity', () => {
    const many = [BILL, CARROT, PLUNDERER, CROOK, DISPUTE, MANUFACTOR, SUNBORN, IRONWORKS,
      { ...CROOK, scryfallId: 'crook-2' }];
    const out = discoverCollection(many, { perKind: 6, perCard: 2 });
    const use = new Map<string, number>();
    for (const c of out) for (const p of c.participants) use.set(p.oracleId, (use.get(p.oracleId) ?? 0) + 1);
    for (const n of use.values()) expect(n).toBeLessThanOrEqual(2);
  });
});
