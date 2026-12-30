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
const BLACK_FOOD_PAYOFF = card({ name: 'Black Food Payoff', scryfallId: 'bfp', typeLine: 'Enchantment', colorIdentity: ['B'], oracleText: 'Whenever you sacrifice a Food, you lose 1 life.' });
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
    const out = discoverCollection([BILL, CARROT, BLACK_FOOD_PAYOFF]);
    const food = out.find((c) => c.kind === 'treasure-food-clue-sacrifice');
    expect(food).toBeDefined();
    expect(food!.participants.map((p) => p.name)).toEqual(['Bill the Pony', 'Black Food Payoff']);
    // Bill's Food is a token from a white card; Plunderer's payoff is black; combined identity is B and W.
    expect(food!.requiredColors).toEqual(['B', 'W']);
  });

  it('is available only when both participants have an unassigned physical copy', () => {
    const inDeck = { ...BLACK_FOOD_PAYOFF, ownedUnassigned: 0 };
    const out = discoverCollection([BILL, inDeck]);
    const food = out.find((c) => c.kind === 'treasure-food-clue-sacrifice');
    expect(food).toBeDefined();
    expect(food!.availableNow).toBe(false);
  });

  it('excludes cards that are not commander legal', () => {
    const illegal = { ...BLACK_FOOD_PAYOFF, commanderLegal: false };
    const out = discoverCollection([BILL, illegal]);
    expect(out.some((c) => c.participants.some((p) => p.name === 'Black Food Payoff'))).toBe(false);
  });

  it('negative control: a card that only makes Food, with no payoff, is not paired', () => {
    const out = discoverCollection([BILL, card({ name: 'Plain Food Maker', scryfallId: 'plain', typeLine: 'Creature', colorIdentity: ['W'], oracleText: 'When this creature enters, create a Food token.' })]);
    expect(out.filter((c) => c.kind === 'treasure-food-clue-sacrifice')).toHaveLength(0);
  });

  it('lists only legendary creatures whose identity contains the required colours as potential commanders', () => {
    const out = discoverCollection([BILL, CARROT, BLACK_FOOD_PAYOFF, LEGENDARY_WHITE]);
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
    const out = discoverCollection([BILL, BLACK_FOOD_PAYOFF], { deckOracleIds: [BLACK_FOOD_PAYOFF.oracleId] });
    const food = out.find((c) => c.kind === 'treasure-food-clue-sacrifice')!;
    expect(food.alreadyInDeck).toEqual(['Black Food Payoff']);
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

const PUPPET_FOR_TEST = card({ name: 'Inquisitive Puppet', scryfallId: 'puppet2', typeLine: 'Creature — Homunculus', colorIdentity: ['U'], oracleText: 'When this creature enters, create a 1/1 white Human creature token.' });
describe('Collection Discovery: Mechanist review fixes', () => {
  const NUKA = card({ name: 'Nuka-Cola Vending Machine', scryfallId: 'nuka', typeLine: 'Artifact', colorIdentity: [],
    oracleText: '{1}, {T}: Create a Food token.\nWhenever you sacrifice a Food, create a tapped Treasure token.' });
  const BARRIER = card({ name: 'Gleaming Barrier', scryfallId: 'barrier', typeLine: 'Artifact Creature — Wall', colorIdentity: [],
    oracleText: 'Defender\nWhen this creature dies, create a Treasure token.' });
  const TRACKER = card({ name: 'Tireless Tracker', scryfallId: 'tracker', typeLine: 'Creature — Human Scout', colorIdentity: ['G'],
    oracleText: 'Whenever you sacrifice a Clue, put a +1/+1 counter on this creature.' });
  const SPIDER = card({ name: 'Spider-Ham, Peter Porker', scryfallId: 'spider', typeLine: 'Legendary Creature — Pig', colorIdentity: ['G'],
    oracleText: 'When Spider-Ham enters, create a Food token.' });
  const CACHE = card({ name: 'Cache Grab', scryfallId: 'cache', typeLine: 'Instant', colorIdentity: ['G'],
    oracleText: 'Mill five cards. You may put a permanent card from among them into your hand. If you control a Squirrel or returned a Squirrel card to your hand this way, create a Food token.' });
  const GOOSE = card({ name: 'Gilded Goose', scryfallId: 'goose', typeLine: 'Creature — Bird', colorIdentity: ['G'],
    oracleText: '{1}, {T}: Create a Food token.\n{T}, Sacrifice a Food: Add one mana of any color.' });
  const PUPPET = card({ name: 'Inquisitive Puppet', scryfallId: 'puppet', typeLine: 'Creature — Homunculus', colorIdentity: ['U'],
    oracleText: 'When this creature enters, create a 1/1 white Human creature token.' });
  const DOUBLING = card({ name: 'Doubling Season', scryfallId: 'doubling', typeLine: 'Enchantment', colorIdentity: ['G'],
    oracleText: 'If an effect would create one or more tokens under your control, twice that many of those tokens are created instead.' });

  it('negative control: a Treasure producer is not paired with a Food-sacrifice payoff (Nuka-Cola)', () => {
    const out = discoverCollection([NUKA, BARRIER, TRACKER]);
    expect(out.some((c) => c.kind === 'treasure-food-clue-sacrifice' && c.participants.some((p) => p.name === 'Nuka-Cola Vending Machine') && c.participants.some((p) => p.name === 'Gleaming Barrier'))).toBe(false);
  });

  it('negative control: a Food producer is not paired with a Clue-sacrifice payoff (Tireless Tracker)', () => {
    const out = discoverCollection([SPIDER, TRACKER]);
    expect(out.filter((c) => c.kind === 'treasure-food-clue-sacrifice')).toHaveLength(0);
  });

  it('a conditional token line is not an unconditional producer (Cache Grab)', () => {
    const out = discoverCollection([CACHE, GOOSE]);
    expect(out.filter((c) => c.kind === 'artifact-mana-conversion' && c.participants.some((p) => p.name === 'Cache Grab'))).toHaveLength(0);
  });

  it('positive control: Food producer and Food-sacrifice mana consumer still pair (Gilded Goose)', () => {
    const out = discoverCollection([SPIDER, GOOSE]);
    expect(out.some((c) => c.kind === 'artifact-mana-conversion')).toBe(true);
  });

  it('a Food/Treasure/Clue-specific multiplier does not multiply a creature token (Academy Manufactor vs Inquisitive Puppet)', () => {
    const out = discoverCollection([PUPPET, MANUFACTOR]);
    expect(out.filter((c) => c.kind === 'token-multiplier')).toHaveLength(0);
  });

  it('a generic doubling effect still multiplies a creature token (Doubling Season)', () => {
    const out = discoverCollection([PUPPET, DOUBLING]);
    expect(out.some((c) => c.kind === 'token-multiplier')).toBe(true);
  });

  it('recursion and sacrifice-draw are disabled until typed checks exist', () => {
    const out = discoverCollection([IRONWORKS, DISPUTE, PLUNDERER, CROOK, MANUFACTOR, SUNBORN]);
    expect(out.some((c) => c.kind === 'recursion-loop' || c.kind === 'sacrifice-draw')).toBe(false);
  });

  it('negative control: a counter doubler is not a token multiplier (Innkeeper\'s Talent)', () => {
    const TALENT = card({ name: "Innkeeper's Talent", scryfallId: 'talent', typeLine: 'Enchantment', colorIdentity: ['G'],
      oracleText: 'If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead.' });
    const out = discoverCollection([SPIDER, TALENT]);
    expect(out.filter((c) => c.kind === 'token-multiplier' && c.participants.some((p) => p.name === "Innkeeper's Talent"))).toHaveLength(0);
  });

  it('negative control: a conditional add-on trigger is not a replacement multiplier (Mr. House)', () => {
    const HOUSE = card({ name: 'Mr. House, President and CEO', scryfallId: 'house', typeLine: 'Legendary Creature — Human', colorIdentity: ['U'],
      oracleText: 'Whenever you roll a 4 or higher, create a 3/3 colorless Robot artifact creature token. If you rolled 6 or higher, instead create that token and a Treasure token.' });
    const out = discoverCollection([SPIDER, HOUSE]);
    expect(out.filter((c) => c.kind === 'token-multiplier' && c.participants.some((p) => p.name === 'Mr. House, President and CEO'))).toHaveLength(0);
  });

  it('positive control: Xorn (a replacement that names Treasure) multiplies a Treasure producer', () => {
    const XORN = card({ name: 'Xorn', scryfallId: 'xorn', typeLine: 'Creature — Elemental', colorIdentity: ['R'],
      oracleText: 'If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token.' });
    const out = discoverCollection([BARRIER, XORN]);
    expect(out.some((c) => c.kind === 'token-multiplier' && c.participants.some((p) => p.name === 'Xorn'))).toBe(true);
  });

  it('an engine-verified pair carries its evidence class and limitation; unverified pairs stay text-matched', () => {
    const BARRIER_M = card({ name: 'Gleaming Barrier', scryfallId: 'gb', typeLine: 'Artifact Creature — Wall', colorIdentity: [],
      oracleText: 'Defender\nWhen this creature dies, create a Treasure token.' });
    const MFR = card({ name: 'Academy Manufactor', scryfallId: 'mfr2', typeLine: 'Artifact Creature — Assembly-Worker', colorIdentity: [],
      oracleText: 'If you would create a Clue, Food, or Treasure token, instead create one of each.' });
    const out = discoverCollection([BARRIER_M, MFR, SUNBORN]);
    const verified = out.find((c) => c.participants.some((p) => p.name === 'Gleaming Barrier') && c.participants.some((p) => p.name === 'Academy Manufactor'))!;
    expect(verified.evidence).toBe('engine-verified-with-limitations');
    expect(verified.limitation).toMatch(/Deadly Dispute/);
    for (const c of out.filter((x) => x !== verified)) expect(c.evidence).toBe('text-matched');
  });

  it('negative control: an artifact-token replacement does not multiply a creature token (Stridehangar Automaton vs Inquisitive Puppet)', () => {
    const STRIDE = card({ name: 'Stridehangar Automaton', scryfallId: 'stride', typeLine: 'Artifact Creature — Robot', colorIdentity: [],
      oracleText: 'If one or more artifact tokens would be created under your control, those tokens plus an additional 1/1 colorless Thopter artifact creature token with flying are created instead.' });
    const out = discoverCollection([PUPPET_FOR_TEST, STRIDE]);
    expect(out.filter((c) => c.kind === 'token-multiplier')).toHaveLength(0);
  });

  it('negative control: a Treasure producer is not paired with a Food-sacrifice mana ability (Gilded Goose)', () => {
    const VAULT = card({ name: 'Treasure Vault', scryfallId: 'vault', typeLine: 'Land', colorIdentity: ['G'],
      oracleText: '{T}: Add {C}.\n{X}{X}, {T}, Sacrifice this land: Create X Treasure tokens.' });
    const GOOSE_TEXT = card({ name: 'Gilded Goose', scryfallId: 'goose2', typeLine: 'Creature — Bird', colorIdentity: ['G'],
      oracleText: '{1}, {T}: Create a Food token.\n{T}, Sacrifice a Food: Add one mana of any color.' });
    const out = discoverCollection([VAULT, GOOSE_TEXT]);
    expect(out.filter((c) => c.kind === 'artifact-mana-conversion' && c.participants.some((p) => p.name === 'Treasure Vault') && c.participants.some((p) => p.name === 'Gilded Goose'))).toHaveLength(0);
  });

  it('negative control: an equipped-creature death trigger needs equipment this scope does not model (Avarice Amulet)', () => {
    const AMULET = card({ name: 'Avarice Amulet', scryfallId: 'amulet', typeLine: 'Artifact — Equipment', colorIdentity: [],
      oracleText: 'Equipped creature gets +0/+2.\nWhenever equipped creature dies, create a Treasure token.\nEquip {2}' });
    const out = discoverCollection([IRONWORKS, AMULET]);
    expect(out.filter((c) => c.kind === 'sacrifice-death-engine' && c.participants.some((p) => p.name === 'Avarice Amulet'))).toHaveLength(0);
  });

  it('potential commanders are not truncated: a legendary commander beyond the first five is still listed', () => {
    const cmdrs = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map((n, i) => card({ name: `${n}, Commander`, scryfallId: `cmdr${i}`, typeLine: 'Legendary Creature — Human', colorIdentity: ['U'], oracleText: '' }));
    // A colourless concept (Ironworks sacrifices Barrier): every owned legendary creature fits its identity.
    const out = discoverCollection([IRONWORKS, BARRIER, ...cmdrs]);
    const c = out.find((x) => x.kind === 'sacrifice-death-engine')!;
    expect(c.potentialCommanders).toHaveLength(6);
  });

  it('negative control: a Food sacrifice in a trigger is not a sacrifice cost (Nuka-Cola)', () => {
    const NUKA2 = card({ name: 'Nuka-Cola Vending Machine', scryfallId: 'nuka3', typeLine: 'Artifact', colorIdentity: [],
      oracleText: '{1}, {T}: Create a Food token.\nWhenever you sacrifice a Food, create a tapped Treasure token.' });
    const out = discoverCollection([NUKA2, SOLEMN_FOR_TEST]);
    expect(out.filter((c) => c.kind === 'sacrifice-death-engine' && c.participants.some((p) => p.name === 'Nuka-Cola Vending Machine'))).toHaveLength(0);
  });

  it('negative control: Gilded Goose sacrificing a Food is not a death outlet for Solemn Simulacrum', () => {
    const GOOSE3 = card({ name: 'Gilded Goose', scryfallId: 'goose3', typeLine: 'Creature — Bird', colorIdentity: ['G'],
      oracleText: '{1}, {T}: Create a Food token.\n{T}, Sacrifice a Food: Add one mana of any color.' });
    const out = discoverCollection([GOOSE3, SOLEMN_FOR_TEST]);
    expect(out.filter((c) => c.kind === 'sacrifice-death-engine')).toHaveLength(0);
  });

  it('negative control: an ability that adds a counter is not a mana ability (Clue sacrifice)', () => {
    const COUNTER = card({ name: 'Counter Clue Thing', scryfallId: 'cct', typeLine: 'Artifact', colorIdentity: ['G'],
      oracleText: 'Sacrifice a Clue: Add a +1/+1 counter on target creature.' });
    const out = discoverCollection([COUNTER, BILL]);
    expect(out.filter((c) => c.kind === 'artifact-mana-conversion')).toHaveLength(0);
  });

  it('negative control: a counter doubler is not a token multiplier even if the card also makes tokens elsewhere', () => {
    const DOUBLER = card({ name: 'Counter Doubler', scryfallId: 'cdbl', typeLine: 'Enchantment', colorIdentity: ['G'],
      oracleText: 'If an effect would put one or more +1/+1 counters on a permanent you control, it puts twice that many of those counters on that permanent instead. Whenever you create a token, draw a card.' });
    const out = discoverCollection([PUPPET_FOR_TEST, DOUBLER]);
    expect(out.filter((c) => c.kind === 'token-multiplier' && c.participants.some((p) => p.name === 'Counter Doubler'))).toHaveLength(0);
  });

  it('negative control: "another creature enters" cannot be the blinked card itself (Soul Warden)', () => {
    const WARDEN = card({ name: 'Soul Warden', scryfallId: 'warden', typeLine: 'Creature — Human Cleric', colorIdentity: ['W'],
      oracleText: 'Whenever another creature enters, you gain 1 life.' });
    const out = discoverCollection([DAYDREAM_FOR_TEST, WARDEN]);
    expect(out.filter((c) => c.kind === 'blink-enter-engine' && c.participants.some((p) => p.name === 'Soul Warden'))).toHaveLength(0);
  });

  it('negative control: a blink that returns the card to hand is not a re-entry producer', () => {
    const BOUNCE = card({ name: 'Bounce Blink', scryfallId: 'bounce', typeLine: 'Instant', colorIdentity: ['W'],
      oracleText: 'Exile target creature you control, then return it to its owner\'s hand.' });
    const out = discoverCollection([BOUNCE, PUPPET_FOR_TEST]);
    expect(out.filter((c) => c.kind === 'blink-enter-engine')).toHaveLength(0);
  });
});

const SOLEMN_FOR_TEST = card({ name: 'Solemn Simulacrum', scryfallId: 'solemn2', typeLine: 'Artifact Creature — Golem', colorIdentity: [],
  oracleText: 'When Solemn Simulacrum enters, you may search your library for a basic land card.\nWhen Solemn Simulacrum dies, you may draw a card.' });
const DAYDREAM_FOR_TEST = card({ name: 'Daydream', scryfallId: 'daydream2', typeLine: 'Sorcery', colorIdentity: ['W'],
  oracleText: 'Exile target creature you control, then return that card to the battlefield under your control. Put a +1/+1 counter on it.' });
