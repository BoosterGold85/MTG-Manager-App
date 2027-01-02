#!/usr/bin/env python3
"""Commander-independent strategy discovery over the universal mechanical registry.

Pipeline (each link records its evidence; nothing here is engine-verified):

1. Profile: parse the commander's typed grants ("<types> spells you cast from <zone> have <keyword>") and
   cast triggers from oracle text. Sentences with extra qualifiers (e.g. "legendary creature spells") are
   skipped and listed, not guessed.
2. Pathways: link each grant to supporting cards in the pool: cast suppliers, keyword payoffs (optional), and
   ability-copy amplifiers (CR 707.10: copying a triggered ability; copying a spell is not casting it).
3. Coverage: counts in the universe or among owned Oracle ids with an unassigned copy, checked against
   HEURISTIC thresholds. A meets-threshold result is not a claim that the deck works in play.
4. Draft: a 99-card non-commander list (63 spells, 36 lands) for one pathway, with colour identity, legality
   (including Attraction exclusion, CR 718.2), singleton, and ownership restriction when an overlay is given.

Evidence levels:
  rules-cited   the keyword has a Comprehensive Rules entry in the registry (cr_rules recorded)
  text-parsed   the condition was parsed from oracle text by a pattern
Nothing produced here may feed Plan Fit, Brew Score, upgrade ranking, confidence or collection writes.
"""
import argparse
import json
import os
import re
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from profiles import text_of  # noqa: E402

TYPE_WORDS = {'creature', 'instant', 'sorcery', 'artifact', 'enchantment', 'planeswalker', 'land'}
ZONE_WORDS = {'your hand': 'hand', 'your graveyard': 'graveyard', 'exile': 'exile'}
# Objects that are not cards in a constructed deck. Attractions are excluded by CR 718.2.
NON_DECK_LAYOUTS = {'token', 'double_faced_token', 'emblem', 'art_series', 'reversible_card', 'attraction', 'planar',
                    'scheme', 'vanguard', 'dungeon', 'host', 'augment'}
NON_DECK_TYPES = ('attraction', 'contraption', 'dungeon', 'plane', 'phenomenon', 'scheme', 'vanguard', 'conspiracy',
                  'ante', 'token', 'emblem')
THRESHOLDS = {'suppliers': 12, 'cheap_hits': 10}  # heuristic coverage thresholds, not validated against play
CAST_MIN_MV = 3  # a cascade hit must cost less than the spell cast, so suppliers should cost 3+
HIT_MAX_MV = 2   # cheap hits for cascade: nonland cards of mana value 2 or less (proxy)


def load_jsonl(path):
    with open(path, encoding='utf-8') as fh:
        for line in fh:
            line = line.strip()
            if line:
                yield json.loads(line)


def keyword_index(registry):
    out = {}
    for e in registry['entries']:
        if e['kind'] == 'keyword-ability':
            out[e['label'].lower()] = {'id': e['id'], 'cr_rules': e.get('cr_rules') or [], 'verification': e['verification']}
    return out


def type_line(c):
    return (c.get('type_line') or '').lower()


def is_land(c):
    return 'land' in type_line(c)


def is_basic(c):
    return type_line(c).startswith('basic land')


def is_playable_card(c):
    """True for objects that are cards in a constructed deck. Attractions and other non-deck objects are excluded."""
    if c.get('layout') in NON_DECK_LAYOUTS:
        return False
    t = type_line(c)
    return not any(re.search(r'\b' + w + r'\b', t) for w in NON_DECK_TYPES)


def commander_legal(c):
    return (c.get('legalities') or {}).get('commander') == 'legal'


def identity(c):
    return set(c.get('color_identity') or [])


def within_identity(c, ci):
    return identity(c) <= ci


def owned_key(c):
    """Ownership overlays are keyed by Oracle identity, not by printing."""
    return c.get('oracle_id') or c['id']


def card_has_keyword(c, kw):
    return kw in [k.lower() for k in (c.get('keywords') or [])]


def parse_type_filter(filter_text):
    """Card types if the filter is only types joined by and/or; None when it holds a qualifier."""
    words = re.findall(r'[a-z]+', filter_text.lower())
    if not words:
        return None
    types = []
    for w in words:
        if w in TYPE_WORDS:
            types.append(w)
        elif w not in {'and', 'or'}:
            return None  # a qualifier such as "legendary", "commander", "first", "with mana value"
    return types or None


def sentences_of(c):
    return [s.strip() for s in re.split(r'\n+|(?<=\.)\s+', text_of(c)) if s.strip()]


def commander_profile(c, kw_index):
    """Typed grants and cast triggers from one commander's oracle text, plus intrinsic keywords."""
    grants, triggers, skipped, intrinsic = [], [], [], []
    for kw in c.get('keywords') or []:
        info = kw_index.get(kw.lower())
        if info:
            intrinsic.append({'keyword': kw.lower(), 'rules': info['cr_rules'],
                              'evidence': 'rules-cited' if info['cr_rules'] else 'catalog-only'})
    for s in sentences_of(c):
        low = s.lower().rstrip('.')
        m = re.match(r'^(?P<filter>.+?) spells? you cast(?: from (?P<zone>your hand|your graveyard|exile))? '
                     r'(?:have|has|gain|gains) (?P<kw>[a-z][a-z \-]*)$', low)
        if m:
            kw = m.group('kw').strip()
            types = parse_type_filter(m.group('filter'))
            info = kw_index.get(kw)
            if info and types:
                grants.append({
                    'keyword': kw, 'types': types, 'zone': ZONE_WORDS.get(m.group('zone') or '', None),
                    'event': 'cast', 'text': s, 'rules': info['cr_rules'],
                    'evidence': 'rules-cited' if info['cr_rules'] else 'catalog-only',
                    'parsed': 'text-parsed',
                })
            elif info:
                skipped.append({'text': s, 'reason': 'qualifier in the spell filter'})
            continue
        t = re.search(r'whenever you cast (?:an? |one or more )?(?P<filter>[a-z ]+?) spells?(?P<rest>.*)$', low)
        if t:
            types = parse_type_filter(t.group('filter'))
            if types and not re.match(r'^\s*(with|that|from|of|if|using|in|during|which|each|for|at|on)\b', t.group('rest')):
                triggers.append({'event': 'cast', 'types': types, 'text': s, 'evidence': 'text-parsed'})
            else:
                skipped.append({'text': s, 'reason': 'unsupported trigger shape'})
    return {'commander': c['name'], 'grants': grants, 'triggers': triggers, 'intrinsic': intrinsic, 'skipped': skipped}


def is_triggered_copier(c):
    """Copies a triggered ability (CR 707.10). Excludes activated-ability copiers and copiers of opponents' abilities."""
    for s in sentences_of(c):
        low = s.lower()
        if not re.search(r'copy (?:target |that |the )?(?:activated or )?triggered ability', low):
            continue
        if 'opponent' in low:
            continue
        if re.search(r'\bsource\b|\bfrom (?:a|an|another) ', low):
            continue  # copy is restricted to a source type; not a general amplifier
        return True
    return False


def is_copy_spell_card(c):
    return any(re.search(r'copy (?:target |that |the )?(?:instant|sorcery|spell)', s.lower()) for s in sentences_of(c))


NON_SIMPLE_CAST_LAYOUTS = {'prepare', 'adventure', 'omen', 'split', 'flip', 'transform', 'modal_dfc', 'meld', 'reversible_card'}


def simple_cast(c):
    """A single face castable from hand at its printed mana value. Multi-face layouts are excluded (conservative)."""
    return c.get('layout') not in NON_SIMPLE_CAST_LAYOUTS


def is_supplier(c, types):
    if not is_playable_card(c) or is_land(c) or not simple_cast(c):
        return False
    return any(t in type_line(c) for t in types)


def build_pathways(profile, pool, ci, owned=None):
    """Pathways for one commander profile. owned: optional set of Oracle ids with a copy unassigned.

    Cascade-specific rules (mana value 3+ suppliers, cheap-hit proxy, copy-amplified pathway) apply only to
    cascade. Other granted keywords get a supplier-and-payoff pathway with no cascade assumptions."""
    pathways = []
    in_pool = [c for c in pool if is_playable_card(c) and commander_legal(c) and within_identity(c, ci)
               and c['name'] != profile['commander']]
    amplifiers = [c for c in in_pool if is_triggered_copier(c)]
    for g in profile['grants']:
        cascade = g['keyword'] == 'cascade'
        suppliers = [c for c in in_pool if is_supplier(c, g['types'])
                     and (not cascade or (c.get('cmc') or 0) >= CAST_MIN_MV)]
        payoffs = [c for c in in_pool if card_has_keyword(c, g['keyword'])]
        counts = {'suppliers': len(suppliers), 'payoffs': len(payoffs)}
        names = {'suppliers': [c['name'] for c in suppliers], 'payoffs': [c['name'] for c in payoffs]}
        if cascade:
            hits = [c for c in in_pool if not is_land(c) and simple_cast(c) and (c.get('cmc') or 0) <= HIT_MAX_MV]
            counts['cheap_hits'] = len(hits)
            counts['amplifiers'] = len(amplifiers)
            names['amplifiers'] = [c['name'] for c in amplifiers]
        pathway = {
            'id': f"cast-grant:{g['keyword']}",
            'summary': f"Cast {'/'.join(g['types'])} spells from {g['zone'] or 'anywhere'} to trigger {g['keyword']}",
            'mechanic': g['keyword'],
            'links': [
                {'role': 'commander-grant', 'text': g['text'], 'evidence': g['evidence'], 'rules': g['rules']},
                {'role': 'engine-supplier', 'filter': g['types'],
                 'min_mana_value': CAST_MIN_MV if cascade else None, 'evidence': 'text-parsed'},
                {'role': 'keyword-payoff', 'keyword': g['keyword'], 'evidence': g['evidence'], 'required': False},
            ],
            'counts': counts,
            'filter_types': g['types'],
            'basis_evidence': 'rules-cited' if g['evidence'] == 'rules-cited' else 'catalog-only',
            'names': names,
        }
        if cascade:
            pathway['proxies'] = {'cheap_hits': f'nonland, single-face, mana value <= {HIT_MAX_MV}; stands in for '
                                                'cascade hits, not simulated'}
        if owned is not None:
            pathway['owned'] = {k: sum(1 for c in pool_list if owned_key(c) in owned)
                                for k, pool_list in _owned_lists(suppliers, payoffs, cascade, in_pool, amplifiers).items()}
        pathways.append(pathway)
        if cascade and amplifiers:
            amp = json.loads(json.dumps(pathway))
            amp['id'] = f"copy-amplified:{g['keyword']}"
            amp['summary'] = f"Copy triggered abilities to add {g['keyword']} triggers per cast"
            amp['links'].append({'role': 'ability-copy-amplifier', 'cards': [c['name'] for c in amplifiers],
                                 'evidence': 'rules-cited', 'rule': '707.10',
                                 'caveat': 'Copying a spell is not casting it (707.10). Copying the commander is '
                                           'subject to the legend rule (704.5j).'})
            pathways.append(amp)
    return pathways


def _owned_lists(suppliers, payoffs, cascade, in_pool, amplifiers):
    out = {'suppliers': suppliers, 'payoffs': payoffs}
    if cascade:
        out['cheap_hits'] = [c for c in in_pool if not is_land(c) and simple_cast(c) and (c.get('cmc') or 0) <= HIT_MAX_MV]
        out['amplifiers'] = amplifiers
    return out


def coverage(pathway, key='counts'):
    """Heuristic coverage check. Not validated against play; the output says so."""
    counts = pathway.get(key) or {}
    checked = {k: THRESHOLDS[k] for k in THRESHOLDS if k in counts}
    short = {k: v - counts.get(k, 0) for k, v in checked.items() if counts.get(k, 0) < v}
    if pathway['id'].startswith('copy-amplified') and counts.get('amplifiers', 0) == 0:
        status = 'not-met'
        short = {'amplifiers': 1}
    elif not short:
        status = 'meets-heuristic-thresholds'
    elif counts.get('suppliers', 0) >= 1:
        status = 'partial'
    else:
        status = 'not-met'
    return {'status': status, 'short_by': short, 'thresholds': checked,
            'note': 'Heuristic thresholds; not validated against play.'}


def pick_lands(picked, pool, ci, commander_name, owned, total):
    """Up to 5 owned nonbasic lands inside the identity, then basics split by coloured pips in the picks.
    Basics are not tracked in the collection and are not ownership-checked."""
    nonbasic = [c for c in pool if is_land(c) and not is_basic(c) and is_playable_card(c) and commander_legal(c)
                and ci and identity(c) and identity(c) <= ci and c['name'] != commander_name]
    if owned is not None:
        nonbasic = [c for c in nonbasic if owned_key(c) in owned]
    nonbasic = sorted(nonbasic, key=lambda c: c['name'])[:5]
    basics_needed = total - len(nonbasic)
    pips = Counter()
    for c in picked:
        for colour in 'WUBRG':
            pips[colour] += (c.get('mana_cost') or '').count('{' + colour)
    colours = [x for x in sorted(ci) if x in 'WUBRG']
    weights = {x: pips.get(x, 0) for x in colours}
    if sum(weights.values()) == 0:
        weights = {x: 1 for x in colours}  # no coloured pips in the picks: split evenly
    total_w = sum(weights.values())
    basic_name = {'W': 'Plains', 'U': 'Island', 'B': 'Swamp', 'R': 'Mountain', 'G': 'Forest'}
    out = [{'name': c['name'], 'count': 1, 'kind': 'nonbasic'} for c in nonbasic]
    alloc = {x: int(basics_needed * weights[x] / total_w) for x in colours}
    left = basics_needed - sum(alloc.values())
    for x in sorted(colours, key=lambda x: -weights[x])[:left]:
        alloc[x] += 1
    for x in colours:
        if alloc[x]:
            out.append({'name': basic_name[x], 'count': alloc[x], 'kind': 'basic'})
    return out


def build_deck(pathway, pool, ci, commander_name, owned=None, lands_target=36, spells_target=63):
    """Non-land draft for one pathway. Deterministic. Not a recommendation: curve, interaction and play quality are
    not assessed. Cascade pathways take amplifiers, then MV 3+ suppliers, cheap hits and payoffs; other keywords take
    suppliers and payoffs, then any legal card to reach the target."""
    cascade = pathway['mechanic'] == 'cascade'
    amp_names = set(pathway.get('names', {}).get('amplifiers', []))

    def ok(c):
        if not (is_playable_card(c) and commander_legal(c) and within_identity(c, ci)) or is_land(c):
            return False
        if c['name'] == commander_name:
            return False
        if c['name'] in amp_names and not pathway['id'].startswith('copy-amplified'):
            return False  # amplifiers belong only in the amplified draft
        return owned is None or owned_key(c) in owned

    picked, names = [], set()

    def take(lst, cap):
        for c in sorted(lst, key=lambda c: (c.get('cmc') or 0, c['name'])):
            if len(picked) >= cap:
                break
            if c['name'] in names:
                continue
            names.add(c['name'])
            picked.append(c)

    filter_types = pathway.get('filter_types', ['instant', 'sorcery'])
    take([c for c in pool if c['name'] in amp_names and ok(c)], 3)
    if cascade:
        take([c for c in pool if ok(c) and is_supplier(c, filter_types) and (c.get('cmc') or 0) >= CAST_MIN_MV], 30)
        take([c for c in pool if ok(c) and simple_cast(c) and (c.get('cmc') or 0) <= HIT_MAX_MV], 42)
    else:
        take([c for c in pool if ok(c) and is_supplier(c, filter_types)], 30)
    take([c for c in pool if ok(c) and card_has_keyword(c, pathway['mechanic'])], 46)
    take([c for c in pool if ok(c)], spells_target)
    lands = pick_lands(picked, pool, ci, commander_name, owned, lands_target)
    land_total = sum(l['count'] for l in lands)
    return {
        'pathway': pathway['id'],
        'spells': [{'name': c['name'], 'cmc': c.get('cmc'), 'type': c.get('type_line')} for c in picked],
        'spell_count': len(picked),
        'amplifiers_in_draft': sum(1 for c in picked if c['name'] in amp_names),
        'lands': lands,
        'land_count': land_total,
        'total_with_commander': len(picked) + land_total + 1,
        'shortfall': max(0, spells_target - len(picked)),
        'note': 'Draft only. Not a recommendation; play quality and curve are not assessed.',
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--oracle', required=True)
    ap.add_argument('--registry', required=True)
    ap.add_argument('--commander', required=True, help='exact commander name')
    ap.add_argument('--owned', help='optional JSON list of Oracle ids with an unassigned copy (private, read-only)')
    ap.add_argument('--out', help='write JSON report here; default stdout')
    args = ap.parse_args(argv)

    reg = json.load(open(args.registry, encoding='utf-8'))
    kw_index = keyword_index(reg)
    pool = list(load_jsonl(args.oracle))
    commander = next((c for c in pool if c['name'] == args.commander), None)
    if commander is None:
        raise SystemExit(f'commander not found: {args.commander}')
    ci = identity(commander)
    profile = commander_profile(commander, kw_index)
    owned = set(json.load(open(args.owned))) if args.owned else None
    pathways = build_pathways(profile, pool, ci, owned=owned)
    legal = [c for c in pool if is_playable_card(c) and commander_legal(c) and within_identity(c, ci)]
    report = {
        'schema': 'universal-strategy-discovery/2',
        'commander': args.commander,
        'identity': sorted(ci),
        'profile': profile,
        'pool_size': len(legal),
        'pathways': [],
        'controls': {
            'copy_spell_cards_in_pool': sum(1 for c in legal if is_copy_spell_card(c)),
            # Copy-spell cards that ALSO copy a triggered ability (e.g. 'activated or triggered ability'); listed by name.
            'copy_spell_cards_also_triggered_copiers': sorted(c['name'] for c in legal if is_copy_spell_card(c) and is_triggered_copier(c)),
        },
    }
    for p in pathways:
        entry = {k: v for k, v in p.items() if k != 'names'}
        entry['coverage_universe'] = coverage(p, 'counts')
        if owned is not None:
            entry['coverage_owned'] = coverage(p, 'owned')
        report['pathways'].append(entry)
    if owned is not None:
        report['drafts'] = []
        for p, entry in zip(pathways, report['pathways']):
            if entry['coverage_owned']['status'] == 'not-met':
                report['drafts'].append({'pathway': p['id'], 'not_built': 'coverage not met: ' + json.dumps(entry['coverage_owned']['short_by'])})
            else:
                report['drafts'].append(build_deck(p, pool, ci, args.commander, owned=owned))
    text = json.dumps(report, indent=2, ensure_ascii=False)
    if args.out:
        with open(args.out, 'w', encoding='utf-8') as fh:
            fh.write(text)
    else:
        print(text)


if __name__ == '__main__':
    main()
