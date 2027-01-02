#!/usr/bin/env python3
"""General relationship resolver over functional clauses.

Clauses are extracted from oracle text by general patterns (event words, effect verbs, cost shapes), not by card
name. Each card gets produced keys (what it makes happen) and consumed keys (what it reacts to or pays for).
Relations are joined on matching keys and checked against constraints. Two cards that merely share a word do not
relate unless a produced key matches a consumed key. Unmatched text is recorded as 'unparsed' and any relation that
depends on it is flagged unknown-dependent.

Relation types (sparse, typed, directional; src -> dst):
  trigger_link         src produces an event that dst's trigger consumes (event match only; no value claim)
  payoff_link          as trigger_link, and dst's triggered effect produces something of its own (a payoff)
  resource_conversion  src produces a resource that dst pays or spends
  amplification        src copies a triggered ability or doubles damage for an event dst consumes
  prohibition          src forbids casting; dst consumes cast_spell (conflict)
Group-level summaries (not edges): resource_competition, redundancy.
Nothing here is engine-verified. Evidence is 'text-parsed' with clause text attached.
"""
import json
import re
from collections import defaultdict

RELATION_TYPES = ('trigger_link', 'payoff_link', 'resource_conversion', 'amplification', 'prohibition')
RESOURCES = ('food', 'treasure', 'clue')
NUM = {'a': 1, 'an': 1, 'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5}
TYPE_WORDS = ('creature', 'instant', 'sorcery', 'artifact', 'enchantment', 'planeswalker', 'land')


# Words that can create or react to a game event. Unparsed text without them (equip, crew, enchant, mana costs,
# static stat lines) describes characteristics and cannot create the event relations this resolver derives.
EVENT_WORDS = re.compile(r"(?i)\b(whenever|when|at the beginning|cast|casts|enters?|create|draw|gains?|loses?|sacrifice|destroy|exile|return|mill|deals?|damage|roll|copy|counter|discard|fights?|regenerate|put|search|reveal|surveil|scry|investigate|explore|proliferate|double|prevent|can'?t|cannot|attacks?|blocks?|becomes?|transform|dies|die|leaves?|sacrifices|pay|costs? less|costs? more)\b")


def _counter_polarity(text):
    """'+1/+1' or '-1/-1' when the text names a polarity; '' when it does not (matches either)."""
    m = re.search(r'([+-]\d+/[+-]\d+) counters?', text)
    return m.group(1) if m else ''


def _scope(text):
    t = text.lower()
    if re.search(r'\b(this creature|this permanent|this artifact|this enchantment|this land|it)\b', t) and 'you control' not in t:
        return 'self'
    if re.search(r'\byou control\b', t):
        return 'you_control'
    return ''


def _amp_scope(text, name=''):
    """Scope of a damage-doubling effect from its subject: you control, the card itself, or any source."""
    t = text.lower()
    m = re.search(r'double all damage (.+?) would deal', t)
    if not m:
        return 'any'
    subject = m.group(1).strip()
    if 'you control' in subject:
        return 'you_control'
    stem = (name or '').split(',')[0].split(' // ')[0].strip().lower()
    if subject in ('this creature', 'it', 'this permanent') or (stem and subject.startswith(stem)):
        return 'self'
    return 'any'


def sentences(text):
    text = re.sub(r'\([^)]*\)', '', text or '')  # reminder text restates rules; it never creates clauses
    return [s.strip().rstrip('.') for s in re.split(r'\n+|(?<=\.)\s+', text) if s.strip()]


def _types_in(words):
    return sorted({w for w in re.findall(r'[a-z]+', words) if w in TYPE_WORDS})


def extract(card):
    """Returns a card profile: produced keys, consumed keys, pays (costs), unparsed sentences, and clause texts."""
    prod, cons, pays, prohib = [], [], [], []
    unparsed, clauses = [], []
    text = card.get('oracle_text') or '\n'.join((f.get('oracle_text') or '') for f in (card.get('card_faces') or []))
    for s in sentences(text):
        low = s.lower()
        matched = False
        start = len(clauses)
        kws = {k.lower() for k in card.get('keywords') or []}
        words = [w.strip() for w in re.split(r',|\band\b', low) if w.strip()]
        if words and all(w in kws or w.replace('-', ' ') in kws for w in words):
            clauses.append(('keyword', 'keyword:' + ','.join(words), s))
            continue
        head = low.split(':', 1)[0] if ':' in low else ''
        is_cost = bool(re.match(r'^(\{|sacrifice|tap|pay|discard|exile|remove)', head.strip()) or '{' in head)
        cost_part, effect = (head, low.split(':', 1)[1]) if is_cost else ('', low)
        # costs of activated abilities
        for m in re.finditer(r'sacrifice (a|an|this|another|one|two|three|four|five|\d+) (food|treasure|clue)s?\b', cost_part):
            pays.append(m.group(2))
            n = NUM.get(m.group(1), None)
            clauses.append(('cost', f'pays:{m.group(2)}' + (f' x{n}' if n and n > 1 else ''), s)); matched = True
        # trigger conditions
        t = re.match(r'^(whenever|when|at the beginning of|if) (.*?),\s+(.*)$', low)
        if t and re.search(r'\bwould\b', t.group(2)):
            t = None
            clauses.append(('replacement', 'replacement:not_modelled', s)); matched = True
        if t:
            cond, rest = t.group(2), t.group(3)
            if re.search(r'beginning of (?:each|your|the) upkeep', low):
                cons.append('time:upkeep'); clauses.append(('trigger', 'time:upkeep', s)); matched = True
            if re.search(r'beginning of (?:each|the|your) end step', low):
                cons.append('time:end_step'); clauses.append(('trigger', 'time:end_step', s)); matched = True
            cm = re.fullmatch(r'you cast (a|an|one or more|your first|the first|each)?\s*((?:(?:instant|sorcery|creature|artifact|enchantment|planeswalker)(?: or | and )?)*)\s*spells?', cond.strip())
            if cm and (cm.group(2).strip() == '' or _types_in(cm.group(2))):
                types = _types_in(cm.group(2)) or ['any']
                first = cm.group(1) in ('your first', 'the first', 'each') or 'first' in cond
                cons.append(f'cast_spell:{"/".join(types)}' + (':first' if first else ''))
                clauses.append(('trigger', cons[-1], s)); matched = True
            em = re.search(r'\b(?:another |a |an |one or more )?([a-z]+ )?(lands?|creatures?|[a-z]+s?) (?:you control )?enters?\b', cond)
            if re.search(r'\benters?\b', cond) and em:
                subj = em.group(0)
                stem = (card.get('name') or '').split(',')[0].split(' // ')[0].lower()
                if (stem and stem in cond) or re.match(r'^(this|it)\b', cond.strip()) or re.search(r'\bthis (creature|permanent|artifact|enchantment|land)\b', cond):
                    key = 'enter:self'
                elif 'land' in subj:
                    key = 'enter:land'
                elif 'creature' in subj:
                    key = 'enter:creature'
                else:
                    sub = (em.group(2) or '').strip().rstrip('s').capitalize()
                    key = f'enter:subtype:{sub}' if sub else 'enter:any'
                if re.search(r'\bnontoken\b', cond):
                    key += '@nontoken'
                cons.append(key); clauses.append(('trigger', key, s)); matched = True
            rm = re.search(r'you roll (?:a |an )?(\d+)(?: or higher| or more)?', cond)
            if rm:
                cons.append(f'roll:min:{rm.group(1)}'); clauses.append(('trigger', cons[-1], s)); matched = True
            if re.search(r'\byou roll (?:a |an )?(?:d\d+|\w+-sided)', cond):
                cons.append('die_roll_any'); clauses.append(('trigger', 'die_roll_any', s)); matched = True
            if re.search(r'\bdeals?\b.*\bdamage\b|\bdamage\b.*\bdealt\b', cond):
                scope = _scope(cond)
                cons.append('damage_dealt' + (f'@{scope}' if scope else '')); clauses.append(('trigger', cons[-1], s)); matched = True
            if re.search(r'\bdraws? (?:a|an|one|two|\w+) cards?\b', cond):
                cons.append('draw_card'); clauses.append(('trigger', 'draw_card', s)); matched = True
            if re.search(r'\bgains? life\b|\bgain life\b', cond):
                cons.append('gain_life'); clauses.append(('trigger', 'gain_life', s)); matched = True
            if re.search(r'\bloses? (?:\w+ )?life\b', cond):
                cons.append('life_loss'); clauses.append(('trigger', 'life_loss', s)); matched = True
            if re.search(r'\bcounters? (?:is|are) put\b|\bput (?:a|one|\w+) .*counters? on\b', cond):
                pol = _counter_polarity(cond)
                cons.append('counter_placed' + (f':{pol}' if pol else '')); clauses.append(('trigger', cons[-1], s)); matched = True
            if re.search(r'\bbecomes blocked\b', cond):
                cons.append('become_blocked'); clauses.append(('trigger', 'become_blocked', s)); matched = True
            if re.search(r'\bdies\b|\bleaves\b', cond):
                cons.append('die_or_leave'); clauses.append(('trigger', 'die_or_leave', s)); matched = True
            effect = rest
        # effects
        for m in re.finditer(r'\b(?:create|and) (?:a |an |two |three |four |\d+ )?(?:[a-z]+ )?(?:\d+/\d+ )?(?:[a-z]+ )?(food|treasure|clue)\b', effect):
            prod.append(m.group(1)); clauses.append(('effect', f'produces:{m.group(1)}', s)); matched = True
        for m in re.finditer(r'create (?:a |an |two |three |four |\d+ )?(?:[a-z]+ )?(\d+/\d+) ([a-z ]*?)token', effect):
            prod.append('token:creature'); clauses.append(('effect', 'produces:token:creature', s)); matched = True
        if re.search(r'\b(?:you|each player who drew a card this way) gains? (?:\d+|\w+) life\b|\byou gain life\b|\bgains? (?:\d+|a|one|two|three|four|five) life\b', effect):
            prod.append('gain_life'); clauses.append(('effect', 'produces:gain_life', s)); matched = True
        if re.search(r'\bdraw (?:a|an|one|two|three|\d+) cards?\b', effect):
            prod.append('draw_card'); clauses.append(('effect', 'produces:draw_card', s)); matched = True
        if re.search(r'\broll (?:a|an) (?:six-sided |d\d+ |\w+-sided )?die\b|\broll (?:a|an) d\d+\b', effect):
            prod.append('die_roll'); clauses.append(('effect', 'produces:die_roll', s)); matched = True
        if re.search(r'\bdouble all damage\b|\bdouble (?:the )?damage\b', effect):
            scope = _amp_scope(effect, card.get('name'))
            prod.append('amplify:damage@' + scope); clauses.append(('effect', f'amplifies:damage@{scope}', s)); matched = True
        if re.search(r'\bcopy target (?:activated or )?triggered ability\b', effect):
            prod.append('amplify:trigger'); clauses.append(('effect', 'amplifies:trigger', s)); matched = True
        gm = re.match(r'^(.+?) spells? you cast (?:from your hand )?(?:have|has|gain|gains) ([a-z][a-z \-]*)$', low)
        if gm and _types_in(gm.group(1)):
            cons.append('cast_spell:' + '/'.join(_types_in(gm.group(1))) + ('@hand' if 'from your hand' in low else ''))
            prod.append('grant:' + gm.group(2).strip())
            clauses.append(('grant', cons[-1], s)); matched = True
        if re.search(r"\bcan'?t cast\b|\bcannot cast\b", effect):
            if not re.search(r'\bopponents?\b', low):
                ptypes = _prohibited_types(low)
                prohib.append('cast_spell:' + '/'.join(sorted(ptypes)))
                clauses.append(('static', 'prohibits:cast_spell:' + '/'.join(sorted(ptypes)), s)); matched = True
            else:
                clauses.append(('static', 'prohibits:cast_spell:opponent_scoped_not_modelled', s)); matched = True
        if re.search(r'\b(?:put|return) (?:a |an |one |\w+ )?(?:basic )?(?:land|lands|land cards?)[^.]*onto the battlefield\b|\byou may play (?:a |an )?land\b|\bplay (?:a |an )?land\b', effect):
            prod.append('enter:land'); clauses.append(('effect', 'produces:enter:land', s)); matched = True
        if re.search(r'\bdeals? \w+ damage\b', effect) and 'damage_dealt' not in prod:
            prod.append('damage_dealt'); clauses.append(('effect', 'produces:damage_dealt', s)); matched = True
        if re.search(r'\bloses? \w+ life\b', effect):
            prod.append('life_loss'); clauses.append(('effect', 'produces:life_loss', s)); matched = True
        if re.search(r'\bput (?:a|an|one|two|\w+) [+-]\d+/[+-]\d+ counters?\b|\bput (?:a|an|one|two) \+1/\+1 counters?\b', effect) or re.search(r'enters with (?:x |\w+ )?[+-]\d+/[+-]\d+ counters?', effect):
            pol = _counter_polarity(effect)
            prod.append('counter_placed' + (f':{pol}' if pol else '')); clauses.append(('effect', 'produces:counter_placed', s)); matched = True
        gk = re.search(r'\b(?:gains?|have|has) (haste|flying|trample|vigilance|deathtouch|lifelink|menace|reach|first strike|hexproof|indestructible)\b', effect)
        if gk:
            prod.append('grant:' + gk.group(1)); clauses.append(('grant', 'produces:grant:' + gk.group(1), s)); matched = True
        if re.search(r"\bcan'?t be (?:countered|regenerated|blocked|destroyed)\b|\bcan'?t block\b", effect):
            clauses.append(('static', 'restricts', s)); matched = True
        if re.search(r'\benters? tapped\b', effect):
            clauses.append(('static', 'modifies:enter_tapped', s)); matched = True
        if re.search(r'\bregenerate\b', effect):
            clauses.append(('effect', 'produces:regeneration_shield', s)); matched = True
        if re.search(r'\bfights?\b', effect):
            prod.append('damage_dealt'); clauses.append(('effect', 'produces:damage_dealt', s)); matched = True
        if re.search(r'\bassigns? combat damage equal to its toughness\b', effect):
            clauses.append(('effect', 'modifies:combat_damage_toughness', s)); matched = True
        if re.search(r'\breturn (?:all |each |a |an |up to \w+ )?[a-z ]*?cards? from your graveyard to the battlefield', effect):
            prod.append('enter:from_graveyard'); clauses.append(('effect', 'produces:enter_from_graveyard', s)); matched = True
        if re.search(r'\bmill \w+ cards?\b', effect):
            prod.append('mill'); clauses.append(('effect', 'produces:mill', s)); matched = True
        added = clauses[start:]
        substantive = [x for x in added if x[0] in ('trigger', 'effect', 'grant', 'static')]
        if not substantive:
            unparsed.append(s)
    tl = (card.get('type_line') or '').lower()
    spell_types = [t for t in ('instant', 'sorcery', 'creature', 'artifact', 'enchantment', 'planeswalker') if t in tl.split('//')[0]]
    if spell_types and 'land' not in tl.split('//')[0]:
        prod.append('cast_spell:' + '/'.join(sorted(spell_types)))
        clauses.append(('cast', prod[-1], card.get('name', '')))
    return {
        'produced': sorted(set(prod)), 'consumed': sorted(set(cons)), 'pays': sorted(set(pays)),
        'prohibits': sorted(set(prohib)), 'unparsed': unparsed, 'clauses': clauses,
        'event_unparsed': [u for u in unparsed if EVENT_WORDS.search(u)],
        'static_unparsed': [u for u in unparsed if not EVENT_WORDS.search(u)],
        'complete': not any(EVENT_WORDS.search(u) for u in unparsed),
    }


def _matches(prod_key, cons_key):
    """Does a produced key satisfy a consumed key's event? Returns (matched, condition or None)."""
    origin = None
    if cons_key.endswith('@hand'):
        cons_key, origin = cons_key[:-len('@hand')], 'cast origin must be hand (origin is not modelled for producers)'
    ok, cond = _matches_core(prod_key, cons_key)
    if ok and origin:
        cond = origin
    return ok, cond


def _matches_core(prod_key, cons_key):
    if prod_key == cons_key:
        return True, None
    if prod_key.startswith('counter_placed') and cons_key.startswith('counter_placed'):
        pp = prod_key.split(':', 1)[1] if ':' in prod_key else ''
        cp = cons_key.split(':', 1)[1] if ':' in cons_key else ''
        if pp and cp and pp != cp:
            return False, None  # +1/+1 counters do not trigger on -1/-1 counters
        return True, None
    if prod_key.startswith('amplify:damage@'):
        scope = prod_key.split('@', 1)[1]
        if scope == 'self':
            return False, None  # intra-card only; see resolve()
        if cons_key.startswith('damage_dealt'):
            cscope = cons_key.split('@', 1)[1] if '@' in cons_key else ''
            if scope == 'any' and cscope != 'self':
                return True, None
            if scope == 'you_control' and cscope == 'you_control':
                return True, None
        return False, None
    if cons_key.endswith('@nontoken'):
        base = cons_key[:-len('@nontoken')]
        if prod_key == 'token:creature':
            return False, None
        return _matches_core(prod_key, base)
    if cons_key.endswith(':first'):
        return (_matches_core(prod_key, cons_key[:-len(':first')])[0]), 'first-spell-each-turn restriction not modelled'
    if cons_key.startswith('cast_spell:') and prod_key.startswith('cast_spell:'):
        p_types = prod_key.split(':')[1].split('/'); c_types = cons_key.split(':')[1].split('/')
        if 'any' in c_types or set(p_types) & set(c_types) or 'any' in p_types:
            return True, None
        return False, None
    if cons_key.startswith('enter:subtype:') and prod_key.startswith('token:'):
        return False, 'unknown token subtype'
    if prod_key == 'amplify:trigger' and cons_key.split(':')[0].split('@')[0] in ('cast_spell', 'enter', 'roll', 'damage_dealt', 'gain_life', 'die_or_leave', 'become_blocked'):
        return True, None
    if cons_key == 'enter:creature' and prod_key == 'token:creature':
        return True, None
    if cons_key.startswith('roll:min:') and prod_key == 'die_roll':
        lo = int(cons_key.split(':')[2])
        return (lo <= 6), ('die can show 6 at most' if lo > 6 else None)
    return False, None


def build_index(pool, profiles):
    """Index profiles by produced and consumed keys for sparse joins (no quadratic scan over the pool)."""
    by_prod = defaultdict(list)
    by_cons = defaultdict(list)
    by_pay = defaultdict(list)
    for cid, p in profiles.items():
        for k in p['produced']:
            by_prod[k].append(cid)
        for k in p['consumed']:
            by_cons[k].append(cid)
        for k in p['pays']:
            by_pay[k].append(cid)
    return by_prod, by_cons, by_pay


def resolve(profiles):
    """Sparse typed edges across all profiles. Returns {type: [edge]} and group summaries."""
    by_prod, by_cons, by_pay = build_index(None, profiles)
    edges = {t: [] for t in RELATION_TYPES}
    # direct synergy and amplification: produced key matches consumed key
    for pk, producers in by_prod.items():
        for ck, consumers in by_cons.items():
            ok, cond = _matches(pk, ck)
            if not ok:
                continue
            for src in producers:
                for dst in consumers:
                    if src == dst:
                        continue
                    if pk.startswith('amplify:'):
                        edges['amplification'].append(_edge(src, dst, 'amplification', pk, ck, profiles, cond))
                    else:
                        payoff = any(not k.startswith('cast_spell') for k in profiles[dst]['produced'])
                        typ = 'payoff_link' if payoff else 'trigger_link'
                        edges[typ].append(_edge(src, dst, typ, pk, ck, profiles, cond))
    # intra-card self-amplification (e.g. 'double all damage this creature would deal')
    for cid, p in profiles.items():
        if 'amplify:damage@self' in p['produced']:
            edges['amplification'].append(dict(_edge(cid, cid, 'amplification', 'amplify:damage@self', 'damage_dealt@self', profiles, None),
                                               scope='self_loop'))
    # resource conversion: produced resource is paid by a cost
    for res in RESOURCES:
        for src in by_prod.get(f'produces:{res}', []) + [c for c in by_prod.get(res, [])]:
            for dst in by_pay.get(res, []):
                if src != dst:
                    edges['resource_conversion'].append(_edge(src, dst, 'resource_conversion', res, f'pays:{res}', profiles, None))
    # prohibition: a card forbids cast_spell, another consumes a cast trigger
    cast_keys = sorted(x for x in by_cons if x.startswith('cast_spell:'))
    for src, p in profiles.items():
        for pk in p['prohibits']:
            ptypes = set(pk.split(':', 1)[1].split('/'))
            for ck in cast_keys:
                ctypes = set(ck.split(':', 1)[1].split('@')[0].split(':')[0].split('/'))
                if not ('any' in ptypes or 'any' in ctypes or ptypes & ctypes):
                    continue
                for dst in by_cons[ck]:
                    if dst != src:
                        edges['prohibition'].append(_edge(src, dst, 'prohibition', pk, ck, profiles, None))
    return edges


NONCREATURE = {'instant', 'sorcery', 'artifact', 'enchantment', 'planeswalker'}


def _prohibited_types(low):
    if 'noncreature' in low:
        return set(NONCREATURE)
    found = set(_types_in(low))
    return found or {'any'}


def _edge(src, dst, typ, pk, ck, profiles, cond):
    unknown = (not profiles[src]['complete']) or (not profiles[dst]['complete'])
    return {
        'type': typ, 'src': src, 'dst': dst, 'produced': pk, 'consumed': ck,
        'conditions': [c for c in [cond] if c],
        'evidence': 'text-parsed',
        'unknown_dependent': unknown,
    }


def group_summaries(profiles, pool_ids):
    """Resource competition (several consumers of one resource) and redundancy (several producers of one key)."""
    cons_by_res = defaultdict(list)
    prod_by_key = defaultdict(list)
    for cid in pool_ids:
        p = profiles.get(cid)
        if not p:
            continue
        for r in p['pays']:
            cons_by_res[r].append(cid)
        for k in p['produced']:
            prod_by_key[k].append(cid)
    return {
        'resource_competition': {r: len(v) for r, v in cons_by_res.items() if len(v) >= 2},
        'redundancy': {k: len(v) for k, v in prod_by_key.items() if len(v) >= 2},
    }


def chains(edges, start, depth=3):
    """Multi-step functional pathways from a start card: length-2 and length-3 chains over synergy and conversion."""
    adj = defaultdict(list)
    for t in ('trigger_link', 'payoff_link', 'resource_conversion'):
        for e in edges[t]:
            adj[e['src']].append(e)
    out = []
    frontier = [[e] for e in adj.get(start, [])]
    for _ in range(depth - 1):
        nxt = []
        for path in frontier:
            for e in adj.get(path[-1]['dst'], []):
                if e['dst'] != start and all(e['dst'] != p['dst'] for p in path):
                    nxt.append(path + [e])
        out.extend(nxt[:200])
        frontier = nxt[:200]
    return out
