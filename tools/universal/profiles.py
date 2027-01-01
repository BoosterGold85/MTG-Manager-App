#!/usr/bin/env python3
"""Global strategic-profile census for Quandrix, derived from public Oracle data before any collection overlay.

Each predicate is a mechanical definition tied to Comprehensive Rules references. Counts are over Oracle identities.
Lift = share of the profile's matches in Green-Blue-identity commander-legal cards, divided by the share of that
same population across the whole Oracle universe. Prints JSON to stdout.
"""
import json, re, sys, collections

def load(path):
    return [json.loads(l) for l in open(path, encoding='utf-8')]

def text_of(c):
    raw = c.get('oracle_text') or '\n'.join(f.get('oracle_text', '') for f in c.get('card_faces', []) if f.get('oracle_text'))
    # Reminder text in parentheses restates rules; it must not create matches. Removed before every predicate.
    raw = re.sub(r'\([^)]*\)', '', raw)
    # "a nonland card that costs less" is a search clause (cascade, discover), not a cost reduction.
    raw = re.sub(r'[^.\n]*\bthat costs? less\b[^.\n]*', '', raw, flags=re.I)
    return raw

def kw(c, name):
    return name in c.get('keywords', [])

PREDICATES = {
    # Keyword abilities (CR 702.x): matched by Scryfall keyword tag, which follows the rules.
    'cascade (702.85)': lambda c, t: kw(c, 'Cascade') or bool(re.search(r'\bhave cascade\b', t, re.I)),
    'storm (702.40)': lambda c, t: kw(c, 'Storm'),
    'flashback (702.34)': lambda c, t: kw(c, 'Flashback'),
    # Spell-cast and copy-spell triggers (CR 601.2, 603, 707.10).
    'spell-cast trigger, you (CR 601.2)': lambda c, t: bool(re.search(r'\bwhenever you cast\b', t, re.I)),
    'spell-cast trigger, cast or copy (CR 601.2, 707.10)': lambda c, t: bool(re.search(r'\bwhenever you cast or copy\b', t, re.I)),
    'magecraft ability word (CR 207.2c)': lambda c, t: bool(re.search(r'\bmagecraft\b', t, re.I)),
    'copies a spell (CR 707.10)': lambda c, t: bool(re.search(r'\bcopy (?:it|that spell|the spell|target (?:instant|sorcery|spell|creature spell|noncreature spell)|a (?:instant|sorcery|spell))\b', t, re.I)) or bool(re.search(r'\bcast (?:this|that|it)[^.]{0,60}, copy it\b', t, re.I)),
    # Casting from a specific zone (CR 601.2a, 400.1).
    # A permission to cast from a zone (CR 601.2a). A cost or condition that names the zone does not count.
    'casts from exile (CR 601.2a)': lambda c, t: bool(re.search(r'\b(?:you may|can) (?:cast|play)[^.]{0,80}\bfrom (?:exile|among cards exiled)', t, re.I)),
    'casts from graveyard (CR 601.2a)': lambda c, t: bool(re.search(r'\b(?:you may|can) (?:cast|play)[^.]{0,80}\bfrom (?:your |a |the )?graveyard', t, re.I)),
    'casts from hand (CR 601.2a)': lambda c, t: bool(re.search(r'\bcast[^.]{0,40}\bfrom your hand\b', t, re.I)),
    'casts from top of library (CR 601.2a)': lambda c, t: bool(re.search(r'\bcast[^.]{0,60}\bfrom the top of your library|\bplay[^.]{0,30}\bfrom the top of your library', t, re.I)),
    # Library manipulation (CR 701.13 mill, 701.22 scry, 701.25 surveil, 701.18 look/reveal).
    'mill (701.17)': lambda c, t: bool(re.search(r'\bmill\b', t, re.I)),
    'scry (701.22)': lambda c, t: kw(c, 'Scry') or bool(re.search(r'\bscry \d', t, re.I)),
    'surveil (701.25)': lambda c, t: kw(c, 'Surveil') or bool(re.search(r'\bsurveil \d', t, re.I)),
    'top-of-library manipulation (CR 401)': lambda c, t: bool(re.search(r'\btop (?:\w+ )?cards? of (?:your|their|a|target|that) library', t, re.I)),
    # Mana value (CR 202.3) and cost modification (CR 601.2f).
    'references mana value (CR 202.3)': lambda c, t: bool(re.search(r'\bmana value\b', t, re.I)),
    'cost reduction (CR 601.2f)': lambda c, t: bool(re.search(r'\bcosts? (?:\{[^}]*\}|\w+ )*?(?:less|\{\d+\} less)\b', t, re.I)) or bool(re.search(r'\bcosts? \{\d+\} less to cast\b', t, re.I)),
    'cost increase (CR 601.2f)': lambda c, t: bool(re.search(r'\bcosts? (?:\{[^}]*\}|\w+ )*?more to cast\b', t, re.I)),
    # Trigger amplification (CR 603.2d).
    'trigger duplication (CR 603.2d)': lambda c, t: bool(re.search(r'triggers? an additional time', t, re.I)),
    # Spell recursion and alternative casting (CR 702.34, 702.138).
    'escape (702.138)': lambda c, t: kw(c, 'Escape'),
    'spell recursion from graveyard (CR 601.2a)': lambda c, t: kw(c, 'Flashback') or kw(c, 'Escape') or bool(re.search(r'\b(?:you may|can) (?:cast|play)[^.]{0,80}\bfrom (?:your |a |the )?graveyard', t, re.I)),
    # Resource conversion (CR 106, 111 treasure).
    'mana production (CR 106.4)': lambda c, t: bool(re.search(r'\badd \{|\badd (?:one|two|three|\w+) mana\b', t, re.I)),
}

def is_gu_legal(c):
    ci = set(c.get('color_identity', []))
    return c.get('legalities', {}).get('commander') == 'legal' and ci <= {'G', 'U'}

def main():
    cards = load(sys.argv[1])
    seen, ids = set(), []
    for c in cards:
        if c.get('oracle_id') in seen:
            continue
        seen.add(c.get('oracle_id'))
        ids.append(c)
    universe = len(ids)
    gu = [c for c in ids if is_gu_legal(c)]
    out = {'universe_identities': universe, 'gu_commander_legal_identities': len(gu), 'profiles': {}}
    for name, pred in PREDICATES.items():
        u = [c for c in ids if pred(c, text_of(c))]
        g = [c for c in gu if pred(c, text_of(c))]
        u_share = len(u) / universe
        g_share = (len(g) / len(gu)) if gu else 0
        out['profiles'][name] = {
            'universe': len(u),
            'gu_legal': len(g),
            'lift_gu_vs_universe': round(g_share / u_share, 2) if u_share else None,
            'sample_gu': sorted(c['name'] for c in g)[:12],
        }
    print(json.dumps(out, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
