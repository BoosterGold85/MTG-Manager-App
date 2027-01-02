#!/usr/bin/env python3
"""Draw reproducible evaluation pairs from the public universe.

Two splits with different seeds: 'dev' (used for tuning) and 'heldout' (frozen; never used for tuning).
Each record is a card pair with both oracle texts, a relation type proposed by the resolver (or none, for
negatives), and no labels. Labels are produced separately by blinded reviewers from the oracle text only.
Uses public Scryfall oracle data; no ownership data is read.
"""
import argparse
import json
import random
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import resolver as R  # noqa: E402
import benchmark as B  # noqa: E402

PER_TYPE = 30
NEG_PER_COMMANDER = 20


def pool_for(cards, cmd):
    ci = set(cmd.get('color_identity') or [])
    return [c for c in cards if B.legal_in_identity(c, ci) and c.get('layout') not in ('token', 'emblem', 'art_series')]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--oracle', required=True)
    ap.add_argument('--split', required=True, choices=['dev', 'heldout', 'heldout2'])
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    seed = {'dev': 101, 'heldout': 202, 'heldout2': 303}[a.split]
    rnd = random.Random(seed)
    cards = B.load(a.oracle)
    by_name = {c['name']: c for c in cards}
    out = []
    for b in B.BENCHMARKS:
        cmd = by_name[b['commander']]
        pool = pool_for(cards, cmd)
        byid = {c['id']: c for c in pool}
        profiles = {c['id']: R.extract(c) for c in pool}
        edges = R.resolve(profiles)
        for typ in R.RELATION_TYPES:
            inc = [e for e in edges[typ] if cmd['id'] in (e['src'], e['dst'])]
            for e in rnd.sample(inc, min(PER_TYPE, len(inc))):
                out.append(dict(split=a.split, commander=cmd['name'], relation_type=typ,
                                a=byid[e['src']]['name'], a_text=byid[e['src']].get('oracle_text') or '',
                                b=byid[e['dst']]['name'], b_text=byid[e['dst']].get('oracle_text') or '',
                                proposed=True, unknown_dependent=e['unknown_dependent']))
        # negatives: pairs with the commander that share a word but have no resolver edge
        neg_pool = [c for c in pool if c['id'] != cmd['id']]
        proposed = {(e['src'], e['dst']) for t in R.RELATION_TYPES for e in edges[t]}
        words = set(w for w in cmd.get('oracle_text', '').lower().split() if len(w) > 4)
        shared = [c for c in neg_pool if words & set((c.get('oracle_text') or '').lower().split())
                  and (cmd['id'], c['id']) not in proposed and (c['id'], cmd['id']) not in proposed]
        for c in rnd.sample(shared, min(NEG_PER_COMMANDER, len(shared))):
            out.append(dict(split=a.split, commander=cmd['name'], relation_type='none',
                            a=cmd['name'], a_text=cmd.get('oracle_text') or '',
                            b=c['name'], b_text=c.get('oracle_text') or '',
                            proposed=False, unknown_dependent=False))
    with open(a.out, 'w', encoding='utf-8') as fh:
        for i, r in enumerate(out):
            r['pair_id'] = f'{a.split}-{i:04d}'
            fh.write(json.dumps(r, ensure_ascii=False) + '\n')
    print(a.split, len(out), 'pairs written to', a.out)


if __name__ == '__main__':
    main()
