// Leaves-the-battlefield pairs for Collection Discovery.
//
// A leaves-the-battlefield ability triggers when a permanent moves from the battlefield to another zone (CR 603.6c).
// That covers "leaves the battlefield" (any zone), "is put into a graveyard from the battlefield" (a sacrifice, never a
// blink or a bounce) and "is exiled from the battlefield" (a blink, never a sacrifice). Plain "dies" is a separate concept.
//
// Both sides are parsed into what they say about the permanent, and a pair needs every stated requirement to be met:
// - Card type is a choice the player makes, so one shared type is enough ("sacrifice an artifact or creature").
// - Anything else the payoff asks for (token, subtype, counters, not dying) must be guaranteed by the two cards alone.
// - Wording that is not understood never matches. A missed pair is better than a false one.

export interface LtbCard {
  name: string;
  typeLine: string;
  oracleText: string;
}

const PERMANENT_TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'];
const ARTIFACT_SUBTYPES = /^(Attraction|Blood|Bobblehead|Clue|Contraption|Equipment|Food|Fortification|Gold|Incubator|Junk|Key|Lander|Map|Mutagen|Powerstone|Spacecraft|Stone|Treasure|Vehicle)$/;
const LAND_SUBTYPES = /^(Cave|Cloud|Desert|Forest|Gate|Island|Lair|Locus|Mine|Mountain|Planet|Plains|Sphere|Swamp|Tower|Town)$/;
const ENCHANTMENT_SUBTYPES = /^(Aura|Background|Cartouche|Case|Class|Curse|Plan|Role|Room|Rune|Saga|Shard|Shrine)$/;
/** Predefined tokens whose own rules let their controller sacrifice them. */
const SELF_SACRIFICING_TOKENS = 'Blood|Clue|Food|Gold|Junk|Lander|Map|Treasure';

type Zone = 'graveyard' | 'exile' | 'hand';

interface Alternative {
  types: Set<string>;
  /** "permanent" offers any one of `types`; "artifact creature" needs all of them. */
  anyType: boolean;
  /** "a token" says nothing about the type, so it only satisfies a payoff that accepts every type. */
  unknownType?: boolean;
  /** Types ruled out by "nonland", "noncreature" and so on. */
  excludedTypes: string[];
  subtypes: string[];
}
/** What a phrase such as "another nontoken creature you control" says about a permanent. */
interface ObjectSpec {
  alternatives: Alternative[];
  /** Restrictions other than type, subtype and token status ("legendary", "blue", "with power 4 or greater"). */
  restrictions: string[];
  excludedSubtypes: string[];
  token: boolean;
  nontoken: boolean;
  another: boolean;
  youControl: boolean;
}

interface Removal {
  zone: Zone;
  object: ObjectSpec;
  /** The permanent that leaves is the producer itself. */
  self: boolean;
  /** An ability that can run again, so it can also remove a token the same card made earlier. */
  repeatable: boolean;
}

interface Payoff {
  zones: Zone[];
  /** The payoff watches itself ("When this creature leaves the battlefield"). */
  self: boolean;
  object: ObjectSpec | null;
  /** "without dying" / "if it didn't die". */
  notDying: boolean;
  /** "if it had counters on it": '' for any counter, or the counter's name. */
  counter: string | null;
}

/** The card's text with reminder text removed and its own name written as "~". Quoted abilities belong to other objects. */
function ownText(c: LtbCard): string {
  let text = c.oracleText.replace(/\([^)]*\)/g, '');
  // In Commander the commander is a given, so an ability granted to it is available. Every other quoted ability is not.
  text = text.replace(/Commander creatures you own have "([^"]*)"/g, (_, granted: string) => (/\bthis creature\b/i.test(granted) ? '' : granted));
  text = text.replace(/"[^"]*"/g, '""');
  const names = c.name.split(' // ').flatMap((n) => [n, n.split(',')[0]]).sort((a, b) => b.length - a.length);
  for (const n of names) if (n) text = text.split(n).join('~');
  return text;
}

const ownLines = (c: LtbCard) => ownText(c).split('\n').map((l) => l.trim()).filter(Boolean);
const sentencesOf = (line: string) => line.split(/(?<=\.)\s+/).filter(Boolean);

/** Types and subtypes common to every face, because the text does not say which face is on the battlefield. */
function ownAlternative(c: LtbCard): Alternative {
  const faces = c.typeLine.split(' // ').map((face) => {
    const [left, right = ''] = face.split(/\s+[—–-]\s+/);
    return { types: left.toLowerCase().split(/\s+/), subtypes: right.split(/\s+/).filter(Boolean) };
  });
  return {
    types: new Set(PERMANENT_TYPES.filter((t) => faces.every((f) => f.types.includes(t)))),
    anyType: false,
    excludedTypes: PERMANENT_TYPES.filter((t) => !faces.some((f) => f.types.includes(t))),
    subtypes: faces[0].subtypes.filter((s) => faces.every((f) => f.subtypes.includes(s))),
  };
}
const isPermanent = (c: LtbCard) => ownAlternative(c).types.size > 0;
const isLegendary = (c: LtbCard) => c.typeLine.split(' // ').every((f) => /\bLegendary\b/.test(f));

const singular = (w: string) => (/^(Plains|Locus)$/.test(w) ? w : /^Elves$/.test(w) ? 'Elf' : /^Dwarves$/.test(w) ? 'Dwarf' : /^Wolves$/.test(w) ? 'Wolf' : w.replace(/ies$/, 'y').replace(/s$/, ''));
const typeOfSubtype = (s: string) => (ARTIFACT_SUBTYPES.test(s) ? 'artifact' : LAND_SUBTYPES.test(s) ? 'land' : ENCHANTMENT_SUBTYPES.test(s) ? 'enchantment' : 'creature');
const QUANTIFIER = /^(?:up to (?:one|two|three|four|five|x)|any number of|one or more|a|an|all|each|x|one|two|three|four|five|six|seven)\s+/i;

/** Parses an object phrase. Returns null when it names something other than a permanent you could use. */
function parseObject(phrase: string): ObjectSpec | null {
  let s = phrase.trim();
  const spec: ObjectSpec = { alternatives: [], restrictions: [], excludedSubtypes: [], token: false, nontoken: false, another: false, youControl: false };
  if (!QUANTIFIER.test(s) && !/^(another|target|other)\s/i.test(s)) return null;
  for (let before = ''; before !== s;) {
    before = s;
    s = s.replace(QUANTIFIER, '').replace(/^target\s+/i, '').replace(/^(?:another|other)\s+/i, () => { spec.another = true; return ''; });
  }
  const yours = /\s+you (?:control|own)\b/i;
  if (/\b(controls?|opponents?|players?|cards?|spells?|graveyards?|choice|attacking you)\b/i.test(s.replace(yours, ''))) return null;
  // The relative clause goes first: "you control" inside it describes something else.
  s = s.replace(/\s+(?:with|that|that's|of|from|in|on|named|chosen|attached|blocking)\b.*$/i, (q) => { spec.restrictions.push(q.trim()); return ''; });
  s = s.replace(yours, () => { spec.youControl = true; return ''; });
  for (const part of s.split(/\s*,?\s+(?:and\/or|and|or)\s+|\s*,\s*/)) {
    const alt: Alternative = { types: new Set(), anyType: false, excludedTypes: [], subtypes: [] };
    let bareToken = false;
    for (const raw of part.split(/\s+/).filter(Boolean)) {
      const w = singular(raw);
      if (w === 'permanent') { alt.anyType = true; PERMANENT_TYPES.forEach((t) => alt.types.add(t)); }
      else if (PERMANENT_TYPES.includes(w)) alt.types.add(w);
      else if (w === 'token') { spec.token = true; bareToken = true; }
      else if (w === 'nontoken') spec.nontoken = true;
      else if (/^non/.test(w) && PERMANENT_TYPES.includes(w.slice(3))) alt.excludedTypes.push(w.slice(3));
      else if (/^non-[A-Z]/.test(w)) spec.excludedSubtypes.push(w.slice(4));
      else if (/^[A-Z][a-z]/.test(w)) alt.subtypes.push(w);
      else spec.restrictions.push(w.toLowerCase());
    }
    if (!alt.types.size) alt.subtypes.forEach((x) => alt.types.add(typeOfSubtype(x)));
    if (!alt.types.size && bareToken) { alt.anyType = true; alt.unknownType = true; PERMANENT_TYPES.forEach((t) => alt.types.add(t)); }
    alt.excludedTypes.forEach((t) => alt.types.delete(t));
    if (!alt.types.size) return null;
    spec.alternatives.push(alt);
  }
  // "a creature or Treasure token": unclear which of the choices must be a token.
  if (spec.token && spec.alternatives.length > 1) return null;
  return spec;
}

const SELF = '(?:~|this (?:artifact|aura|case|class|creature|enchantment|equipment|land|permanent|saga|vehicle))';
const SELF_ONLY = new RegExp(`^${SELF}$`, 'i');

function selfObject(c: LtbCard): ObjectSpec {
  return { alternatives: [ownAlternative(c)], restrictions: isLegendary(c) ? ['legendary'] : [], excludedSubtypes: [], token: false, nontoken: true, another: false, youControl: true };
}

/** Every way the card's own text takes a permanent you control off the battlefield. */
function removals(c: LtbCard): Removal[] {
  const out: Removal[] = [];
  const permanent = isPermanent(c);
  const add = (zone: Zone, phrase: string, repeatable: boolean, needsYou: boolean) => {
    const p = phrase.trim();
    if (SELF_ONLY.test(p)) {
      if (permanent) out.push({ zone, object: selfObject(c), self: true, repeatable: false });
      return;
    }
    const object = parseObject(p);
    if (object && (object.youControl || !needsYou)) out.push({ zone, object: { ...object, youControl: true }, self: false, repeatable });
  };
  for (const line of ownLines(c)) {
    // Costs: the part of an activated ability before the colon.
    const colon = line.indexOf(':');
    const activated = colon > 0 && !/\b(When|Whenever|If|At)\b/.test(line.slice(0, colon));
    if (activated) {
      const cost = line.slice(0, colon).replace(/^.*—\s*/, '');
      const sacrifice = /\bsacrifice (.+?)(?:, (?=\{|pay\b|discard\b|exile\b|remove\b|tap\b|return\b)|$)/i.exec(cost);
      if (sacrifice) add('graveyard', sacrifice[1], permanent, false);
      const exile = /\bexile (.+?)(?:, |$)/i.exec(cost);
      if (exile) add('exile', exile[1], permanent, true);
      const bounce = /\breturn (.+?) to (?:(?:its|their) owner(?:'s|s') hands?|your hand)\b/i.exec(cost);
      if (bounce) add('hand', bounce[1], permanent, true);
    }
    const effect = activated ? line.slice(colon + 1).trim() : line;
    for (const sentence of sentencesOf(effect)) {
      const additional = /\badditional cost to cast this spell, (?:you may )?sacrifice (.+?)(?: or (?:pay|discard|exile|remove|tap|return)\b.*)?\.$/i.exec(sentence);
      if (additional) { add('graveyard', additional[1], false, false); continue; }
      // A conditional sentence, or one about another player, is not something the card simply does for you.
      if (/\b(if|unless|opponent|would|player)\b/i.test(sentence.replace(/^Whenever [^,]*\bplayer, /, ''))) continue;
      const repeatable = permanent && (activated || /\b(Whenever|At the beginning)\b/.test(sentence));
      const sacrifice = /(?:^|, |\byou may |\bthen )sacrifice (.+?)(?:\.$|, then\b)/i.exec(sentence);
      if (sacrifice && !SELF_ONLY.test(sacrifice[1].trim())) add('graveyard', sacrifice[1], repeatable, false);
      const bounce = /\breturn (.+?) to (?:(?:its|their) owner(?:'s|s') hands?|your hand)\b/i.exec(sentence);
      // "When this dies, return it" moves a card that has already left the battlefield.
      if (bounce && !/\b(dies|graveyard)\b/i.test(sentence)) add('hand', bounce[1], repeatable, true);
      // Exiling your own permanent counts even when nothing returns it.
      const exile = /(?:^|, |\byou may |\bthen )exile ([^,]+?)(?:\.$|, )/i.exec(sentence);
      if (exile && !SELF_ONLY.test(exile[1].trim())) add('exile', exile[1], repeatable, true);
    }
    // Blinks can span two sentences: "Exile X. Return that card to the battlefield at the beginning of the next end step."
    const blink = /(^|[^.]*?\b)exile ([^.]+?)(?:, then |\. (?:At the beginning of [^.,]*, )?)return (?:it|them|that card|those cards|each of them) to the battlefield\b/i.exec(effect);
    if (blink && !/\b(if|unless|opponent)\b/i.test(blink[1])) add('exile', blink[2], permanent && (activated || /\b(Whenever|At the beginning)\b/.test(blink[1])), false);
  }
  return out;
}

interface MadeToken { types: Set<string>; subtypes: string[]; /** Zone the token goes to through its own or its maker's text. */ leavesTo: Zone | null }

/** Tokens the card creates under your control without a stated condition. */
function madeTokens(c: LtbCard, skipLine: (line: string) => boolean = () => false): MadeToken[] {
  const out: MadeToken[] = [];
  for (const line of ownLines(c)) {
    if (skipLine(line)) continue;
    for (const sentence of sentencesOf(line)) {
      if (/\b(if|unless|would|instead)\b|\benters (?:un)?tapped,/i.test(sentence)) continue;
      if (/(?:^|, |: |— |\bthen |\band )investigate\b/i.test(sentence)) out.push({ types: new Set(['artifact']), subtypes: ['Clue'], leavesTo: 'graveyard' });
      for (const m of sentence.matchAll(/\bcreate ([^.]*?)\btokens?\b([^.]*)/gi)) {
        const lead = sentence.slice(0, m.index);
        if (/\bwhen(?:ever)? you $/i.test(lead) || /\b(opponents?|players?|controller|owner)(?: may| each)? $/i.test(lead)) continue;
        const known = new RegExp(`\\b(${SELF_SACRIFICING_TOKENS})\\s*(?:artifact )?$`).exec(m[1]);
        if (known) { out.push({ types: new Set(['artifact']), subtypes: [known[1]], leavesTo: 'graveyard' }); continue; }
        const copyOfCreature = !m[1].replace(QUANTIFIER, '').replace(/\b(tapped|and|attacking)\b/g, '').trim() && /^ that(?:'s a copy|(?: a)?re copies) of [^,]*\bcreature\b/i.test(m[2]);
        if (!/\bcreature $/.test(m[1]) && !copyOfCreature) continue;
        // The maker may remove the token by itself: "Sacrifice it at the beginning of the next end step."
        const after = line.slice(line.indexOf(sentence) + sentence.length);
        const gone = /^\s*(sacrifice|exile) (?:it|them|that token|those tokens|the tokens?) at (?:the beginning of|end of)/i.exec(after) ?? /^\s*At (?:the beginning of|end of)[^.,]*, (sacrifice|exile) (?:it|them|that token|those tokens|the tokens?)\./i.exec(after);
        out.push({
          types: new Set(/\bartifact\b/.test(m[1]) ? ['artifact', 'creature'] : ['creature']),
          subtypes: copyOfCreature ? [] : m[1].split(/\s+/).filter((w) => /^[A-Z][a-z]/.test(w)),
          leavesTo: gone ? (/sacrifice/i.test(gone[1]) ? 'graveyard' : 'exile') : null,
        });
      }
    }
  }
  return out;
}

/** The trigger hurts you or only undoes an earlier effect, so making it happen is not a payoff. */
const DRAWBACK = /^(?:you )?(?:lose the game|lose \d+ life|sacrifice|discard)\b|^(?:that|enchanted) \w+'s controller\b|^(?:destroy|exile|sacrifice) (?:that|enchanted)\b|^the exiled cards?'s? owner\b|^return the exiled\b|^(?:return|each player returns)\b[^.]*\bexiled with\b|^return (?:that|those|each) (?:exiled )?cards? to the battlefield under (?:its|their) owner/i;
const EVENT = /\b(?:leaves? the battlefield( without dying)?|(?:is|are) put into (?:a|your|its owner's|their owners') graveyards? from the battlefield|(?:is|are) (?:exiled|put into exile) from the battlefield)$/i;
const TRIGGER = /\b(?:When|Whenever) ([^.]*?\b(?:leaves? the battlefield(?: without dying)?|from the battlefield)), ?(.*)$/;

function payoffs(c: LtbCard): Payoff[] {
  const out: Payoff[] = [];
  if (!isPermanent(c)) return out;
  for (const line of ownLines(c)) {
    const trigger = TRIGGER.exec(line);
    if (!trigger) continue;
    const event = EVENT.exec(trigger[1]);
    if (!event) continue;
    let effect = trigger[2];
    let notDying = Boolean(event[1]);
    let counter: string | null = null;
    const condition = /^if ([^,]*), /i.exec(effect);
    if (condition) {
      const counters = /^(?:it|they) had (?:a |an |one or more )?(.*?)\s*counters? on (?:it|them)$/i.exec(condition[1]);
      if (/^(?:it|they) didn't die$/i.test(condition[1])) notDying = true;
      else if (counters) counter = counters[1];
      else continue; // A condition this scope cannot check.
      effect = effect.slice(condition[0].length);
    }
    if (DRAWBACK.test(effect)) continue;
    const zones: Zone[] = /^leave/i.test(event[0]) ? ['graveyard', 'exile', 'hand'] : /graveyard/i.test(event[0]) ? ['graveyard'] : ['exile'];
    // "Whenever this creature dies or another artifact ..." and "When this artifact enters or ...": keep this event's subject.
    const subject = trigger[1].slice(0, event.index).trim()
      .replace(/^.*\b(?:enters?|dies?|attacks?|blocks?)(?: the battlefield)? or (?=(?:a|an|another|one or more|this|~)(?:\s|$))/i, '')
      .replace(/\s+(?:enters?|dies?|attacks?|blocks?)(?: the battlefield)? or$/i, '');
    for (const part of subject.split(/ or (?=(?:a|an|another|one or more|this)\s|~)/)) {
      if (SELF_ONLY.test(part)) {
        // "this creature" on a card that is not a creature refers to something else.
        const word = /^this (artifact|creature|enchantment|land)$/i.exec(part)?.[1].toLowerCase();
        if (!word || ownAlternative(c).types.has(word)) out.push({ zones, self: true, object: null, notDying, counter });
        continue;
      }
      const object = /^(?:a|an|another|one or more)\s/i.test(part) ? parseObject(part) : null;
      if (object) out.push({ zones, self: false, object, notDying, counter });
    }
  }
  return out;
}

const overlaps = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));
/** Is a permanent with exactly these types and subtypes one that the phrase describes? */
const describes = (phrase: Alternative, types: Set<string>, subtypes: string[]) =>
  (phrase.anyType ? overlaps(phrase.types, types) : [...phrase.types].every((t) => types.has(t))) &&
  !phrase.excludedTypes.some((t) => types.has(t)) && phrase.subtypes.every((x) => subtypes.includes(x));

/** Does a permanent the removal can take satisfy what the payoff watches for? */
function satisfies(object: ObjectSpec, wanted: ObjectSpec): boolean {
  if (wanted.token && !object.token) return false;
  if (wanted.nontoken && object.token) return false;
  if (wanted.restrictions.some((r) => !object.restrictions.includes(r)) || wanted.excludedSubtypes.length) return false;
  return object.alternatives.some((have) => wanted.alternatives.some((want) =>
    (!have.unknownType || want.anyType) && (want.anyType || have.anyType ? overlaps(have.types, want.types) : [...want.types].every((t) => have.types.has(t))) &&
    want.excludedTypes.every((t) => have.excludedTypes.includes(t)) &&
    want.subtypes.every((x) => have.subtypes.includes(x))));
}

/** Can the removal take this specific card? Restrictions that the type line cannot confirm count as no. */
function canTake(object: ObjectSpec, c: LtbCard): boolean {
  const own = ownAlternative(c);
  if (object.token || object.restrictions.some((r) => r !== 'legendary' || !isLegendary(c))) return false;
  if (object.excludedSubtypes.some((s) => own.subtypes.includes(s))) return false;
  return object.alternatives.some((a) => describes(a, own.types, own.subtypes));
}

/** Can the removal take a token that one of the two cards makes? */
function canTakeToken(object: ObjectSpec, t: MadeToken): boolean {
  if (object.nontoken || object.restrictions.length || object.excludedSubtypes.length) return false;
  return object.alternatives.some((a) => describes(a, t.types, t.subtypes));
}

const tokenObject = (t: MadeToken): ObjectSpec => ({ alternatives: [{ types: t.types, subtypes: t.subtypes, anyType: false, excludedTypes: PERMANENT_TYPES.filter((x) => !t.types.has(x)) }], restrictions: [], excludedSubtypes: [], token: true, nontoken: false, another: false, youControl: true });

/** "if it had counters on it": only a card that always enters with counters, and can remove itself, guarantees this. */
function removesItselfWithCounters(c: LtbCard, r: Removal, counter: string): boolean {
  const enters = ownLines(c).map((l) => /^(?:~|this \w+) enters(?: the battlefield)? with (?:a|an|one|two|three|four|five|six|seven|eight|nine|ten) (.*?)\s*counters? on it\./i.exec(l)).find(Boolean);
  return Boolean(enters) && (!counter || enters![1] === counter) && (r.self || (!r.object.another && canTake(r.object, c)));
}

interface Parsed { ways: Removal[]; tokens: MadeToken[]; payoffs: Payoff[]; /** Tokens made by anything except the payoff itself. */ otherTokens: MadeToken[] }
// Every producer is compared with every payoff, so each card's text is parsed once rather than once per pair.
const cache = new WeakMap<LtbCard, Parsed>();
function parsed(c: LtbCard): Parsed {
  let p = cache.get(c);
  if (!p) cache.set(c, p = { ways: removals(c), tokens: madeTokens(c), payoffs: payoffs(c), otherTokens: madeTokens(c, (line) => TRIGGER.test(line)) });
  return p;
}

export const makesPermanentLeave = (c: LtbCard): boolean => parsed(c).ways.length > 0 || parsed(c).tokens.some((t) => t.leavesTo);
export const paysOffWhenPermanentLeaves = (c: LtbCard): boolean => parsed(c).payoffs.length > 0;

/** True when the producer takes a permanent off the battlefield in a way that triggers the payoff. */
export function triggersLeavePayoff(producer: LtbCard, payoffCard: LtbCard): boolean {
  const { ways, tokens: producerTokens } = parsed(producer);
  const { payoffs: watching, otherTokens: payoffTokens } = parsed(payoffCard);
  return watching.some((payoff) => {
    // A creature that is sacrificed dies. Other permanents are not worth separating: such payoffs watch creatures.
    const zoneFits = (z: Zone) => payoff.zones.includes(z) && !(payoff.notDying && z === 'graveyard');
    if (payoff.self) return payoff.counter === null && ways.some((r) => !r.self && zoneFits(r.zone) && canTake(r.object, payoffCard));
    const wanted = payoff.object!;
    if (payoff.counter !== null) {
      return ways.some((r) => zoneFits(r.zone) && removesItselfWithCounters(producer, r, payoff.counter!) && satisfies(selfObject(producer), wanted));
    }
    return ways.some((r) => zoneFits(r.zone) && (
      satisfies(r.object, wanted) ||
      (!r.self && r.repeatable && producerTokens.some((t) => canTakeToken(r.object, t) && satisfies(tokenObject(t), wanted))) ||
      (!r.self && payoffTokens.some((t) => canTakeToken(r.object, t) && satisfies(tokenObject(t), wanted)))
    )) || producerTokens.some((t) => t.leavesTo && zoneFits(t.leavesTo) && satisfies(tokenObject(t), wanted));
  });
}
