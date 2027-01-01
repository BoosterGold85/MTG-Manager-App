import { describe, expect, it } from 'vitest';
import { CONCEPT_TEXT, KINDS, discoverCollection, discoverCollectionReport, type CollectionDiscoveryCard } from '../../src/experimental/collection/collectionDiscovery';

// Type lines and Oracle texts are copied from the repository's JSON fixtures, reminder text included.
const TEXT: Record<string, [typeLine: string, oracleText: string]> = {
  "Reveillark": ["Creature — Elemental", "Flying\nWhen this creature leaves the battlefield, return up to two target creature cards with power 2 or less from your graveyard to the battlefield.\nEvoke {5}{W} (You may cast this spell for its evoke cost. If you do, it's sacrificed when it enters.)"],
  "Watcher for Tomorrow": ["Creature — Human Wizard", "Hideaway 4 (When this creature enters, look at the top four cards of your library, exile one face down, then put the rest on the bottom in a random order.)\nThis creature enters tapped.\nWhen this creature leaves the battlefield, put the exiled card into its owner's hand."],
  "Sewer-veillance Cam": ["Artifact", "Flash\nWhen this artifact enters or leaves the battlefield, you may tap or untap target creature.\n{3}{U}, Sacrifice this artifact: Draw two cards."],
  "Outpost Siege": ["Enchantment", "As this enchantment enters, choose Khans or Dragons.\n• Khans — At the beginning of your upkeep, exile the top card of your library. Until end of turn, you may play that card.\n• Dragons — Whenever a creature you control leaves the battlefield, this enchantment deals 1 damage to any target."],
  "Nadier's Nightblade": ["Creature — Elf Warrior", "Whenever a token you control leaves the battlefield, each opponent loses 1 life and you gain 1 life."],
  "Zurgo Stormrender": ["Legendary Creature — Orc Warrior", "Mobilize 1 (Whenever this creature attacks, create a tapped and attacking 1/1 red Warrior creature token. Sacrifice it at the beginning of the next end step.)\nWhenever a creature token you control leaves the battlefield, draw a card if it was attacking. Otherwise, each opponent loses 1 life."],
  "Boomer Scrapper": ["Creature — Human Soldier", "Whenever this creature enters or attacks, you lose 1 life and create a Junk token. (It's an artifact with \"{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery.\")\nWhenever a token you control leaves the battlefield, put a +1/+1 counter on this creature."],
  "Dour Port-Mage": ["Creature — Frog Wizard", "Whenever one or more other creatures you control leave the battlefield without dying, draw a card.\n{1}{U}, {T}: Return another target creature you control to its owner's hand."],
  "Taeko, the Patient Avalanche": ["Legendary Creature — Turtle Ninja", "Taeko enters tapped.\nWhenever another creature you control leaves the battlefield, if it didn't die, scry 1 and put a +1/+1 counter on Taeko.\nWhenever Taeko attacks, you may pay {U/B}. When you do, target attacking creature can't be blocked this turn."],
  "The Ozolith": ["Legendary Artifact", "Whenever a creature you control leaves the battlefield, if it had counters on it, put those counters on The Ozolith.\nAt the beginning of combat on your turn, if The Ozolith has counters on it, you may move all counters from The Ozolith onto target creature."],
  "Leader's Talent": ["Enchantment — Class", "(Gain the next level as a sorcery to add its ability.)\nWhenever you attack, put a +1/+1 counter on target attacking creature.\n{2}{W}: Level 2\nWhenever a creature you control leaves the battlefield, if it had a counter on it, you gain 2 life.\n{3}{W}: Level 3\nWhenever you cast a spell, put a +1/+1 counter on each creature you control."],
  "Angelic Sleuth": ["Creature — Angel Advisor", "Flying\nWhenever another permanent you control leaves the battlefield, if it had counters on it, investigate. (Create a Clue token. It's an artifact with \"{2}, Sacrifice this token: Draw a card.\")"],
  "Soulherder": ["Creature — Spirit", "Whenever a creature is exiled from the battlefield, put a +1/+1 counter on this creature.\nAt the beginning of your end step, you may exile another target creature you control, then return that card to the battlefield under its owner's control."],
  "God-Eternal Oketra": ["Legendary Creature — Zombie God", "Double strike\nWhenever you cast a creature spell, create a 4/4 black Zombie Warrior creature token with vigilance.\nWhen God-Eternal Oketra dies or is put into exile from the battlefield, you may put it into its owner's library third from the top."],
  "Marionette Apprentice": ["Creature — Human Artificer", "Fabricate 1 (When this creature enters, put a +1/+1 counter on it or create a 1/1 colorless Servo artifact creature token.)\nWhenever another creature or artifact you control is put into a graveyard from the battlefield, each opponent loses 1 life."],
  "Marionette Master": ["Creature — Human Artificer", "Fabricate 3 (When this creature enters, put three +1/+1 counters on it or create three 1/1 colorless Servo artifact creature tokens.)\nWhenever an artifact you control is put into a graveyard from the battlefield, target opponent loses life equal to this creature's power."],
  "Disciple of the Vault": ["Creature — Human Cleric", "Whenever an artifact is put into a graveyard from the battlefield, you may have target opponent lose 1 life."],
  "Scrap Trawler": ["Artifact Creature — Construct", "Whenever this creature dies or another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveyard with lesser mana value."],
  "Femeref Enchantress": ["Creature — Human Druid", "Whenever an enchantment is put into a graveyard from the battlefield, draw a card."],
  "Titania, Protector of Argoth": ["Legendary Creature — Elemental", "When Titania enters, return target land card from your graveyard to the battlefield.\nWhenever a land you control is put into a graveyard from the battlefield, create a 5/3 green Elemental creature token."],
  "Agent of the Iron Throne": ["Legendary Enchantment — Background", "Commander creatures you own have \"Whenever an artifact or creature you control is put into a graveyard from the battlefield, each opponent loses 1 life.\""],
  "Ichor Wellspring": ["Artifact", "When this artifact enters or is put into a graveyard from the battlefield, draw a card."],
  "Chromatic Star": ["Artifact", "{1}, {T}, Sacrifice this artifact: Add one mana of any color.\nWhen this artifact is put into a graveyard from the battlefield, draw a card."],
  "Rancor": ["Enchantment — Aura", "Enchant creature\nEnchanted creature gets +2/+0 and has trample.\nWhen this Aura is put into a graveyard from the battlefield, return it to its owner's hand."],
  "Skyclave Apparition": ["Creature — Kor Spirit", "When this creature enters, exile up to one target nonland, nontoken permanent you don't control with mana value 4 or less.\nWhen this creature leaves the battlefield, the exiled card's owner creates an X/X blue Illusion creature token, where X is the mana value of the exiled card."],
  "Nine Lives": ["Enchantment", "Hexproof\nIf a source would deal damage to you, prevent that damage and put an incarnation counter on this enchantment.\nWhen there are nine or more incarnation counters on this enchantment, exile it.\nWhen this enchantment leaves the battlefield, you lose the game."],
  "Animate Dead": ["Enchantment — Aura", "Enchant creature card in a graveyard\nWhen this Aura enters, if it's on the battlefield, it loses \"enchant creature card in a graveyard\" and gains \"enchant creature put onto the battlefield with this Aura.\" Return enchanted creature card to the battlefield under your control and attach this Aura to it. When this Aura leaves the battlefield, that creature's controller sacrifices it.\nEnchanted creature gets -1/-0."],
  "Banishing Light": ["Enchantment", "When this enchantment enters, exile target nonland permanent an opponent controls until this enchantment leaves the battlefield."],
  "Whip of Erebos": ["Legendary Enchantment Artifact", "Creatures you control have lifelink.\n{2}{B}{B}, {T}: Return target creature card from your graveyard to the battlefield. It gains haste. Exile it at the beginning of the next end step. If it would leave the battlefield, exile it instead of putting it anywhere else. Activate only as a sorcery."],
  "Sardian Avenger": ["Creature — Goblin Warrior", "First strike, trample\nWhenever this creature attacks, it gets +X/+0 until end of turn, where X is the number of artifacts your opponents control.\nWhenever an artifact an opponent controls is put into a graveyard from the battlefield, this creature deals 1 damage to that player."],
  "Serra Paragon": ["Creature — Angel", "Flying\nOnce during each of your turns, you may play a land from your graveyard or cast a permanent spell with mana value 3 or less from your graveyard. If you do, it gains \"When this permanent is put into a graveyard from the battlefield, exile it and you gain 2 life.\""],
  "Ozox, the Clattering King": ["Legendary Creature — Skeleton Noble", "Ozox can't block.\nWhen Ozox dies, create Jumblebones, a legendary 2/1 black Skeleton creature token with \"Jumblebones can't block\" and \"When Jumblebones leaves the battlefield, return target card named Ozox, the Clattering King from your graveyard to your hand.\""],
  "Syr Konrad, the Grim": ["Legendary Creature — Human Knight", "Whenever another creature dies, or a creature card is put into a graveyard from anywhere other than the battlefield, or a creature card leaves your graveyard, Syr Konrad deals 1 damage to each opponent.\n{1}{B}: Each player mills a card. (They each put the top card of their library into their graveyard.)"],
  "Viscera Seer": ["Creature — Vampire Wizard", "Sacrifice a creature: Scry 1. (Look at the top card of your library. You may put that card on the bottom.)"],
  "Ashnod's Altar": ["Artifact", "Sacrifice a creature: Add {C}{C}."],
  "Krark-Clan Ironworks": ["Artifact", "Sacrifice an artifact: Add {C}{C}."],
  "Teysa, Orzhov Scion": ["Legendary Creature — Human Advisor", "Sacrifice three white creatures: Exile target creature.\nWhenever another black creature you control dies, create a 1/1 white Spirit creature token with flying."],
  "Skirk Prospector": ["Creature — Goblin", "Sacrifice a Goblin: Add {R}."],
  "Ephemerate": ["Instant", "Exile target creature you control, then return it to the battlefield under its owner's control.\nRebound (If you cast this spell from your hand, exile it as it resolves. At the beginning of your next upkeep, you may cast this card from exile without paying its mana cost.)"],
  "Eerie Interlude": ["Instant", "Exile any number of target creatures you control. Return those cards to the battlefield under their owner's control at the beginning of the next end step."],
  "Restoration Angel": ["Creature — Angel", "Flash\nFlying\nWhen this creature enters, you may exile target non-Angel creature you control, then return that card to the battlefield under your control."],
  "Ghostly Flicker": ["Instant", "Exile two target artifacts, creatures, and/or lands you control, then return those cards to the battlefield under your control."],
  "Semester's End": ["Instant", "Exile any number of target creatures and/or planeswalkers you control. At the beginning of the next end step, return each of them to the battlefield under its owner's control. Each of them enters with an additional +1/+1 counter on it if it's a creature and an additional loyalty counter on it if it's a planeswalker."],
  "Whitemane Lion": ["Creature — Cat", "Flash\nWhen this creature enters, return a creature you control to its owner's hand."],
  "Temur Sabertooth": ["Creature — Cat", "{1}{G}: You may return another creature you control to its owner's hand. If you do, this creature gains indestructible until end of turn."],
  "Kogla, the Titan Ape": ["Legendary Creature — Ape", "When Kogla enters, it fights up to one target creature you don't control.\nWhenever Kogla attacks, destroy target artifact or enchantment defending player controls.\n{1}{G}: Return target Human you control to its owner's hand. Kogla gains indestructible until end of turn."],
  "Reflector Mage": ["Creature — Human Wizard", "When this creature enters, return target creature an opponent controls to its owner's hand. That creature's owner can't cast spells with the same name as that creature until your next turn."],
  "Unsummon": ["Instant", "Return target creature to its owner's hand."],
  "Azorius Chancery": ["Land", "This land enters tapped.\nWhen this land enters, return a land you control to its owner's hand.\n{T}: Add {W}{U}."],
  "Harrow": ["Instant", "As an additional cost to cast this spell, sacrifice a land.\nSearch your library for up to two basic land cards, put them onto the battlefield, then shuffle."],
  "Evolving Wilds": ["Land", "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle."],
  "Sterling Grove": ["Enchantment", "Other enchantments you control have shroud. (They can't be the targets of spells or abilities.)\n{1}, Sacrifice this enchantment: Search your library for an enchantment card, reveal it, then shuffle and put that card on top."],
  "Mind Stone": ["Artifact", "{T}: Add {C}.\n{1}, {T}, Sacrifice this artifact: Draw a card."],
  "Wily Goblin": ["Creature — Goblin Pirate", "When this creature enters, create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")"],
  "Thraben Inspector": ["Creature — Human Soldier", "When this creature enters, investigate. (Create a Clue token. It's an artifact with \"{2}, Sacrifice this token: Draw a card.\")"],
  "Twinflame": ["Sorcery", "Strive — This spell costs {2}{R} more to cast for each target beyond the first.\nChoose any number of target creatures you control. For each of them, create a token that's a copy of that creature, except it has haste. Exile those tokens at the beginning of the next end step."],
  "War Effort": ["Enchantment", "Creatures you control get +1/+0.\nWhenever you attack, create a 1/1 red Warrior creature token that's tapped and attacking. Sacrifice it at the beginning of the next end step."],
  "Pashalik Mons": ["Legendary Creature — Goblin Warrior", "Whenever Pashalik Mons or another Goblin you control dies, Pashalik Mons deals 1 damage to any target.\n{3}{R}, Sacrifice a Goblin: Create two 1/1 red Goblin creature tokens."],
  "Ghave, Guru of Spores": ["Legendary Creature — Fungus Shaman", "Ghave enters with five +1/+1 counters on it.\n{1}, Remove a +1/+1 counter from a creature you control: Create a 1/1 green Saproling creature token.\n{1}, Sacrifice a creature: Put a +1/+1 counter on target creature."],
  "Geralf, Visionary Stitcher": ["Legendary Creature — Human Wizard", "Zombies you control have flying.\n{U}, {T}, Sacrifice another nontoken creature: Create an X/X blue Zombie creature token, where X is the sacrificed creature's toughness."],
  "Pia Nalaar": ["Legendary Creature — Human Artificer", "When Pia Nalaar enters, create a 1/1 colorless Thopter artifact creature token with flying.\n{1}{R}: Target artifact creature gets +1/+0 until end of turn.\n{1}, Sacrifice an artifact: Target creature can't block this turn."],
  "Generous Plunderer": ["Creature — Human Rogue", "Menace\nAt the beginning of your upkeep, you may create a Treasure token. When you do, target opponent creates a tapped Treasure token.\nWhenever this creature attacks, it deals damage to defending player equal to the number of artifacts they control."],
  "Braids, Arisen Nightmare": ["Legendary Creature — Nightmare", "At the beginning of your end step, you may sacrifice an artifact, creature, enchantment, land, or planeswalker. If you do, each opponent may sacrifice a permanent of their choice that shares a card type with it. For each opponent who doesn't, that player loses 2 life and you draw a card."],
  "Feed the Pack": ["Enchantment", "At the beginning of your end step, you may sacrifice a nontoken creature. If you do, create X 2/2 green Wolf creature tokens, where X is the sacrificed creature's toughness."],
  "Chitterspitter": ["Artifact", "At the beginning of your upkeep, you may sacrifice a token. If you do, put an acorn counter on this artifact.\nSquirrels you control get +1/+1 for each acorn counter on this artifact.\n{G}, {T}: Create a 1/1 green Squirrel creature token."],
  "Deadly Dispute": ["Instant", "As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards and create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")"],
  "Felidar Guardian": ["Creature — Cat Beast", "When this creature enters, you may exile another target permanent you control, then return that card to the battlefield under its owner's control."],
  "Priest of Forgotten Gods": ["Creature — Human Cleric", "{T}, Sacrifice two other creatures: Any number of target players each lose 2 life and sacrifice a creature of their choice. You add {B}{B} and draw a card. (Activate only as an instant.)"],
  "The Gitrog Monster": ["Legendary Creature — Frog Horror", "Deathtouch\nAt the beginning of your upkeep, sacrifice The Gitrog Monster unless you sacrifice a land.\nYou may play an additional land on each of your turns.\nWhenever one or more land cards are put into your graveyard from anywhere, draw a card."],
  "Battle Angels of Tyr": ["Creature — Angel Knight", "Flying, myriad\nWhenever this creature deals combat damage to a player, draw a card if that player has more cards in hand than each other player. Then you create a Treasure token if that player controls more lands than each other player. Then you gain 3 life if that player has more life than each other player."],
  "Umbral Collar Zealot": ["Creature — Human Cleric", "Sacrifice another creature or artifact: Surveil 1. (Look at the top card of your library. You may put it into your graveyard.)"],
  "Corpse Cobble": ["Instant", "As an additional cost to cast this spell, sacrifice any number of creatures.\nCreate an X/X blue and black Zombie creature token with menace, where X is the total power of the sacrificed creatures.\nFlashback {3}{U}{B} (You may cast this card from your graveyard for its flashback cost and any additional costs. Then exile it.)"],
  "Gilded Goose": ["Creature — Bird", "Flying\nWhen this creature enters, create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")\n{1}{G}, {T}: Create a Food token.\n{T}, Sacrifice a Food: Add one mana of any color."],
  "Cyclonic Rift": ["Instant", "Return target nonland permanent you don't control to its owner's hand.\nOverload {6}{U} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")"],
  "Gingerbread Cabin": ["Land — Forest", "({T}: Add {G}.)\nThis land enters tapped unless you control three or more other Forests.\nWhen this land enters untapped, create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")"],
  "Fabrication Foundry": ["Artifact", "{T}: Add {W}. Spend this mana only to cast an artifact spell or activate an ability of an artifact source.\n{2}{W}, {T}, Exile one or more other artifacts you control with total mana value X: Return target artifact card with mana value X or less from your graveyard to the battlefield. Activate only as a sorcery."],
  "Leave": ["Instant", "Return any number of target permanents you own to your hand."],
  "Fireflux Squad": ["Creature — Human Soldier", "Haste\nWhenever this creature attacks, you may exile another target attacking creature you control. If you do, reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield tapped and attacking and the rest on the bottom of your library in a random order."],
};

const KIND = 'leaves-battlefield-payoff';
const make = (name: string, typeLine: string, oracleText: string): CollectionDiscoveryCard => ({
  scryfallId: name, oracleId: name, name, typeLine, oracleText, colorIdentity: [], commanderLegal: true, ownedUnassigned: 1, ownedTotal: 1,
});
const real = (name: string) => make(name, ...TEXT[name]);
/** Does the producer feed the payoff, in that direction, under this kind? */
const pairs = (producer: CollectionDiscoveryCard, payoff: CollectionDiscoveryCard) => {
  const found = discoverCollectionReport([producer, payoff], { perKind: 50, perCard: 50 });
  // A pair an earlier kind already shows is counted once, under that kind.
  return found.concepts.some((c) => c.kind === KIND && c.participants[0].name === producer.name && c.participants[1].name === payoff.name);
};

describe('leaves-the-battlefield payoffs: real connections', () => {
  it.each([
    // "When this creature leaves the battlefield": any way out works, if the producer can take this card.
    ['Viscera Seer', 'Reveillark'], ['Ephemerate', 'Reveillark'], ['Whitemane Lion', 'Reveillark'], ['Deadly Dispute', 'Reveillark'],
    ['Temur Sabertooth', 'Watcher for Tomorrow'], ['Eerie Interlude', 'Watcher for Tomorrow'],
    ['Krark-Clan Ironworks', 'Sewer-veillance Cam'], ['Ghostly Flicker', 'Sewer-veillance Cam'],
    // "Whenever a creature you control leaves the battlefield", behind an ability word.
    ['Viscera Seer', 'Outpost Siege'], ['Ephemerate', 'Outpost Siege'], ['Skirk Prospector', 'Outpost Siege'], ['Teysa, Orzhov Scion', 'Outpost Siege'], ['Feed the Pack', 'Outpost Siege'],
    // Tokens: the pair itself has to supply the token and the way out.
    ['Wily Goblin', 'Nadier\'s Nightblade'], ['Thraben Inspector', 'Nadier\'s Nightblade'], ['Chitterspitter', 'Nadier\'s Nightblade'], ['Generous Plunderer', 'Nadier\'s Nightblade'],
    ['Pashalik Mons', 'Zurgo Stormrender'], ['War Effort', 'Zurgo Stormrender'], ['Twinflame', 'Zurgo Stormrender'], ['Pia Nalaar', 'Zurgo Stormrender'],
    ['Umbral Collar Zealot', 'Boomer Scrapper'],
    // Leaving without dying: blink and bounce.
    ['Ephemerate', 'Dour Port-Mage'], ['Whitemane Lion', 'Dour Port-Mage'], ['Semester\'s End', 'Dour Port-Mage'],
    ['Restoration Angel', 'Taeko, the Patient Avalanche'], ['Kogla, the Titan Ape', 'Taeko, the Patient Avalanche'],
    // "if it had counters on it": Ghave always enters with counters and can sacrifice itself.
    ['Ghave, Guru of Spores', 'The Ozolith'], ['Ghave, Guru of Spores', 'Leader\'s Talent'], ['Ghave, Guru of Spores', 'Angelic Sleuth'],
    ['Chitterspitter', 'Outpost Siege'], ['Chitterspitter', 'Zurgo Stormrender'],
    ['Leave', 'Reveillark'], ['Leave', 'Dour Port-Mage'],
    // Exiled from the battlefield.
    ['Fireflux Squad', 'Soulherder'],
    ['Ephemerate', 'Soulherder'], ['Eerie Interlude', 'God-Eternal Oketra'],
    // Put into a graveyard from the battlefield.
    ['Mind Stone', 'Marionette Apprentice'], ['Mind Stone', 'Disciple of the Vault'], ['Wily Goblin', 'Marionette Master'], ['Gilded Goose', 'Disciple of the Vault'],
    ['Wily Goblin', 'Scrap Trawler'], ['Krark-Clan Ironworks', 'Agent of the Iron Throne'], ['Viscera Seer', 'Agent of the Iron Throne'],
    ['Krark-Clan Ironworks', 'Ichor Wellspring'], ['Krark-Clan Ironworks', 'Chromatic Star'], ['Braids, Arisen Nightmare', 'Rancor'],
    ['Sterling Grove', 'Femeref Enchantress'],
    ['Evolving Wilds', 'Titania, Protector of Argoth'], ['Harrow', 'Titania, Protector of Argoth'],
  ])('%s triggers %s', (producer, payoff) => {
    expect(pairs(real(producer), real(payoff))).toBe(true);
  });
});

describe('leaves-the-battlefield payoffs: near misses', () => {
  it.each([
    ['a sacrificed creature dies', 'Viscera Seer', 'Dour Port-Mage'],
    ['a sacrificed creature dies (if it didn\'t die)', 'Viscera Seer', 'Taeko, the Patient Avalanche'],
    ['a blink exiles, it does not put into a graveyard', 'Ghostly Flicker', 'Disciple of the Vault'],
    ['a blink exiles, it does not put into a graveyard (self)', 'Ghostly Flicker', 'Ichor Wellspring'],
    ['a sacrifice is not an exile', 'Viscera Seer', 'Soulherder'],
    ['a bounce is not an exile', 'Whitemane Lion', 'Soulherder'],
    ['an artifact outlet cannot take a creature', 'Krark-Clan Ironworks', 'Reveillark'],
    ['a creature blink cannot take an artifact', 'Ephemerate', 'Sewer-veillance Cam'],
    ['a creature outlet does not sacrifice lands', 'Viscera Seer', 'Titania, Protector of Argoth'],
    ['an artifact that sacrifices itself is not a creature', 'Mind Stone', 'Outpost Siege'],
    ['bouncing a land does not put it into a graveyard', 'Azorius Chancery', 'Titania, Protector of Argoth'],
    ['the type restriction excludes the payoff (Goblin)', 'Skirk Prospector', 'Reveillark'],
    ['the type restriction excludes the payoff (Human)', 'Kogla, the Titan Ape', 'Reveillark'],
    ['the color restriction cannot be confirmed', 'Teysa, Orzhov Scion', 'Reveillark'],
    ['nothing in the pair supplies a token', 'Viscera Seer', 'Nadier\'s Nightblade'],
    ['a blink of a nontoken creature is not a token leaving', 'Ephemerate', 'Nadier\'s Nightblade'],
    ['a Treasure is not a creature token', 'Wily Goblin', 'Zurgo Stormrender'],
    ['a creature outlet cannot sacrifice the Junk token', 'Viscera Seer', 'Boomer Scrapper'],
    ['the outlet only takes nontoken creatures', 'Geralf, Visionary Stitcher', 'Zurgo Stormrender'],
    ['the nontoken outlet cannot take its own Wolves', 'Feed the Pack', 'Nadier\'s Nightblade'],
    ['the sacrifice is paid before the one-shot spell makes its token', 'Corpse Cobble', 'Zurgo Stormrender'],
    ['a conditional token is not guaranteed', 'Battle Angels of Tyr', 'Nadier\'s Nightblade'],
    ['a sacrificed token is not a land here', 'Chitterspitter', 'Titania, Protector of Argoth'],
    ['a sacrificed token is not an enchantment here', 'Chitterspitter', 'Femeref Enchantress'],
    ['a sacrificed token is not an artifact here', 'Chitterspitter', 'Disciple of the Vault'],
    ['the token needs the land to enter untapped', 'Gingerbread Cabin', 'Nadier\'s Nightblade'],
    ['only an attacking creature can be exiled', 'Fireflux Squad', 'Reveillark'],
    ['the creature may have no counters', 'Viscera Seer', 'The Ozolith'],
    ['the creature may have no counters (blink)', 'Ephemerate', 'Leader\'s Talent'],
    ['the permanent may have no counters', 'Felidar Guardian', 'Angelic Sleuth'],
    ['bounce aimed at an opponent', 'Reflector Mage', 'Reveillark'],
    ['bounce of what you don\'t control', 'Cyclonic Rift', 'Reveillark'],
    ['removal with no sign it is for your own creature', 'Unsummon', 'Reveillark'],
    ['"unless you sacrifice" is an upkeep cost on itself', 'The Gitrog Monster', 'Titania, Protector of Argoth'],
    ['the payoff watches artifacts an opponent controls', 'Krark-Clan Ironworks', 'Sardian Avenger'],
    ['an exile "until this leaves" has no leave trigger', 'Felidar Guardian', 'Banishing Light'],
    ['leaving is a drawback (lose the game)', 'Felidar Guardian', 'Nine Lives'],
    ['leaving is a drawback (sacrifice the creature)', 'Felidar Guardian', 'Animate Dead'],
    ['leaving is a drawback (an opponent gets a token)', 'Ephemerate', 'Skyclave Apparition'],
    ['a replacement effect is not a trigger', 'Felidar Guardian', 'Whip of Erebos'],
    ['the ability belongs to a token, not the card', 'Ephemerate', 'Ozox, the Clattering King'],
    ['the ability belongs to another permanent', 'Braids, Arisen Nightmare', 'Serra Paragon'],
    ['"from anywhere other than the battlefield" and "leaves your graveyard"', 'Ephemerate', 'Syr Konrad, the Grim'],
  ])('%s: %s does not trigger %s', (_why, producer, payoff) => {
    expect(pairs(real(producer), real(payoff))).toBe(false);
  });

  const LARK = real('Reveillark');
  it.each([
    ['another player sacrifices', 'Sorcery', 'Each opponent sacrifices a creature of their choice.'],
    ['another player may sacrifice', 'Enchantment', 'At the beginning of each upkeep, any opponent may sacrifice a creature.'],
    ['exiles without naming your permanent', 'Instant', 'Exile target creature an opponent controls, then return it to the battlefield under its owner\'s control.'],
    ['returns a card that is already in the graveyard', 'Instant', 'Return target creature card from your graveyard to your hand.'],
    ['needs an artifact creature', 'Artifact', 'Sacrifice an artifact creature: Draw a card.'],
    ['excludes the payoff\'s own subtype', 'Instant', 'Exile target non-Elemental creature you control, then return it to the battlefield under its owner\'s control.'],
    ['the ability belongs to other permanents', 'Enchantment', 'Goblins you control have "Sacrifice a creature: Draw a card."'],
    ['the cost is only in reminder text', 'Artifact', 'Flying (Sacrifice a creature: Draw a card.)'],
    ['a trigger with a colon in a quote is not a cost', 'Creature — Human', 'Whenever you sacrifice a creature, create a Gold token with "{T}: Add one mana."'],
  ])('no producer role when it %s', (_why, typeLine, text) => {
    expect(pairs(make('Synthetic', typeLine, text), LARK)).toBe(false);
  });

  it('a nonland blink cannot take an artifact land', () => {
    const blink = make('Nonland Blink', 'Instant', 'Exile target nonland permanent you control, then return that card to the battlefield under its owner\'s control.');
    const text = 'When this land leaves the battlefield, draw a card.';
    expect(pairs(blink, make('Artifact Land', 'Artifact Land', text))).toBe(false);
    expect(pairs(blink, make('Plain Artifact', 'Artifact', text.replace('land', 'artifact')))).toBe(true);
  });

  it('an exile cost on your own permanents counts, but not for a card its restriction cannot confirm', () => {
    const artifacts = make('Artifact Watcher', 'Enchantment', 'Whenever an artifact you control leaves the battlefield, draw a card.');
    expect(pairs(real('Fabrication Foundry'), artifacts)).toBe(true);
    expect(pairs(real('Fabrication Foundry'), real('Sewer-veillance Cam'))).toBe(false);
  });

  it('a payoff restricted beyond type needs the producer to guarantee it', () => {
    const goblins = make('Goblin Watcher', 'Enchantment', 'Whenever a Goblin you control leaves the battlefield, draw a card.');
    expect(pairs(real('Skirk Prospector'), goblins)).toBe(true);
    expect(pairs(real('Viscera Seer'), goblins)).toBe(false);
  });
});

describe('leaves-the-battlefield payoffs: conditions the pair cannot confirm', () => {
  it.each([
    ['an intervening condition', 'Whenever a creature you control leaves the battlefield, if you control an artifact, draw a card.'],
    ['a power restriction', 'Whenever a creature you control with power 4 or greater leaves the battlefield, draw a card.'],
    ['a legendary restriction', 'Whenever a legendary creature you control leaves the battlefield, draw a card.'],
  ])('rejects %s', (_why, text) => {
    expect(pairs(real('Viscera Seer'), make('Watcher', 'Enchantment', text))).toBe(false);
  });

  it.each([
    ['creatures attacking you are not yours', 'Instant', 'Return target creature that\'s attacking you or a planeswalker you control to its owner\'s hand.', 'Whenever a creature you control leaves the battlefield, draw a card.'],
    ['"token" covers only part of the choice', 'Artifact', 'Sacrifice a creature or Treasure token: Draw a card.', 'Whenever a creature token you control leaves the battlefield, draw a card.'],
    ['a Spacecraft is an artifact', 'Artifact', 'Sacrifice a Spacecraft: Draw a card.', 'Whenever a creature you control leaves the battlefield, draw a card.'],
    ['the payoff wants a nontoken', 'Sorcery', 'Create a Treasure token.', 'Whenever a nontoken artifact you control is put into a graveyard from the battlefield, draw a card.'],
    ['the payoff excludes a subtype', 'Artifact', 'Sacrifice a creature: Draw a card.', 'Whenever a non-Human creature you control leaves the battlefield, draw a card.'],
    ['the counter is a different kind', 'Artifact Creature — Construct', 'This creature enters with two charge counters on it.\nSacrifice this creature: Draw a card.', 'Whenever a creature you control leaves the battlefield, if it had a +1/+1 counter on it, draw a card.'],
    ['the card with counters cannot take itself', 'Creature — Human', 'This creature enters with two +1/+1 counters on it.\nSacrifice another creature: Draw a card.', 'Whenever a creature you control leaves the battlefield, if it had counters on it, draw a card.'],
    ['it only gives back what it exiled', 'Artifact', 'Sacrifice an enchantment: Draw a card.', 'When this enchantment leaves the battlefield, each player returns to the battlefield all cards they own exiled with it.'],
    ['it only gives back what it exiled (older wording)', 'Artifact', 'Sacrifice an enchantment: Draw a card.', 'When this enchantment leaves the battlefield, return all cards exiled with it to the battlefield under their owners\' control.'],
  ])('rejects when %s', (_why, typeLine, producer, payoff) => {
    expect(pairs(make('Producer', typeLine, producer), make('Watcher', 'Enchantment', payoff))).toBe(false);
  });

  it('a card that returns itself from the graveyard is not a bounce', () => {
    const phoenix = make('Phoenix', 'Creature — Phoenix', 'When this creature dies, return this creature to its owner\'s hand.');
    expect(pairs(phoenix, real('Dour Port-Mage'))).toBe(false);
  });
});

describe('leaves-the-battlefield kind: boundaries', () => {
  const pool = Object.keys(TEXT).map(real);

  it('stays text-matched and carries the standard limitation', () => {
    const found = discoverCollection(pool, { perKind: 1000, perCard: 1000 }).filter((c) => c.kind === KIND);
    expect(found.length).toBeGreaterThan(40);
    expect(new Set(found.map((c) => c.evidence))).toEqual(new Set(['text-matched']));
    expect(found.every((c) => c.limitation.startsWith('Oracle text matched only.'))).toBe(true);
    expect(CONCEPT_TEXT[KIND]).toMatch(/leave the battlefield/);
  });

  it('is evaluated last, so the shared per-card limit never costs an earlier kind a suggestion', () => {
    expect(KINDS.at(-1)).toBe(KIND);
    const found = discoverCollection(pool);
    const first = found.findIndex((c) => c.kind === KIND);
    expect(first).toBeGreaterThan(0);
    expect(found.slice(first).every((c) => c.kind === KIND)).toBe(true);
  });

  it('a pair that an earlier kind already shows is not repeated', () => {
    const found = discoverCollection([real('Ashnod\'s Altar'), real('Scrap Trawler')], { perKind: 50, perCard: 50 });
    expect(found.map((c) => c.kind)).toEqual(['sacrifice-death-engine']);
  });

  it('two printings of one Oracle identity never pair', () => {
    const a = real('Ghave, Guru of Spores');
    expect(discoverCollection([a, { ...a, scryfallId: 'other' }]).filter((c) => c.kind === KIND)).toHaveLength(0);
  });
});
