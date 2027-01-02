#!/usr/bin/env python3
"""Generalization benchmark: one resolver, six mechanically distinct commanders.

The runner contains no commander-specific logic. Each benchmark only names the commander, the relation types the
benchmark expects to see around it (an expectation, not a pairing list), and synthetic negative controls that must
produce no edge. Relations are text-parsed; none is engine-verified.
"""
import json
import re
import sys
import time
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import resolver as R  # noqa: E402

BENCHMARKS = [
    {'commander': 'Quandrix, the Proof', 'mechanic': 'cascade and spell casting',
     'expect': ['trigger_link']},
    {'commander': 'Bill the Pony', 'mechanic': 'Food and toughness-based combat',
     'expect': ['resource_conversion']},
    {'commander': 'Mr. House, President and CEO', 'mechanic': 'dice rolls and artifact production',
     'expect': ['payoff_link']},
    {'commander': 'Wolverine, Best There Is', 'mechanic': 'damage amplification (self-source doubling; not modelled, expectation intentionally empty)',
     'expect': []},
    {'commander': 'Lumra, Bellow of the Woods', 'mechanic': 'land recursion and landfall',
     'expect': ['trigger_link']},
    {'commander': 'Kwain, Itinerant Meddler', 'mechanic': 'symmetric card draw and asymmetric payoffs',
     'expect': ['payoff_link']},
]


def load(path):
    return [json.loads(l) for l in open(path, encoding='utf-8')]


def legal_in_identity(c, ci):
    return (c.get('legalities') or {}).get('commander') == 'legal' and set(c.get('color_identity') or []) <= ci


def run(oracle_path, benchmarks=BENCHMARKS, sample_controls=True):
    t0 = time.time()
    cards = load(oracle_path)
    by_name = {c['name']: c for c in cards}
    timings = {}
    report = {'schema': 'universal-generalization-benchmark/1', 'benchmarks': []}
    for b in benchmarks:
        cmd = by_name.get(b['commander'])
        if cmd is None:
            report['benchmarks'].append({'commander': b['commander'], 'error': 'not found'})
            continue
        ci = set(cmd.get('color_identity') or [])
        tb = time.time()
        pool = [c for c in cards if legal_in_identity(c, ci) and c.get('layout') not in ('token', 'emblem', 'art_series')]
        ids = {c['id']: c for c in pool}
        profiles = {c['id']: R.extract(c) for c in pool}
        t1 = time.time()
        edges = R.resolve(profiles)
        t2 = time.time()
        cid = cmd['id']
        incident = {t: [e for e in edges[t] if e['src'] == cid or e['dst'] == cid] for t in R.RELATION_TYPES}
        paths = R.chains(edges, cid, depth=3)
        groups = R.group_summaries(profiles, list(ids))
        unknown = sum(1 for t in R.RELATION_TYPES for e in edges[t] if e['unknown_dependent'])
        complete_only = {t: sum(1 for e in edges[t] if not e['unknown_dependent']) for t in R.RELATION_TYPES}
        row = {
            'commander': b['commander'], 'mechanic': b['mechanic'], 'identity': sorted(ci),
            'pool_size': len(pool),
            'commander_profile': {k: profiles[cid][k] for k in ('produced', 'consumed', 'pays', 'complete')},
            'commander_unparsed': profiles[cid]['unparsed'],
            'edges_total': {t: len(edges[t]) for t in R.RELATION_TYPES},
            'edges_incident_to_commander': {t: len(incident[t]) for t in R.RELATION_TYPES},
            'unknown_dependent_edges': unknown,
            'complete_only_edges_total': complete_only,
            'complete_card_fraction': round(sum(1 for p in profiles.values() if p['complete']) / max(1, len(profiles)), 4),
            'expected_types_present': {t: len(incident[t]) > 0 for t in b['expect']},
            'chains_len_2_3': len(paths),
            'group_summaries': {k: dict(sorted(v.items(), key=lambda x: -x[1])[:10]) for k, v in groups.items()},
            'examples': {t: [{'src': ids[e['src']]['name'], 'dst': ids[e['dst']]['name'],
                              'produced': e['produced'], 'consumed': e['consumed'], 'conditions': e['conditions']}
                             for e in incident[t][:3]] for t in R.RELATION_TYPES if incident[t]},
            'timing_seconds': {'pool_and_extract': round(t1 - tb, 2), 'resolve': round(t2 - t1, 2)},
        }
        report['benchmarks'].append(row)
    report['controls'] = negative_controls() if sample_controls else {}
    report['total_seconds'] = round(time.time() - t0, 2)
    return report


def negative_controls():
    """Synthetic cards that share a word with a mechanic but must not relate. Any edge here is a failure."""
    base = {'legalities': {'commander': 'legal'}, 'color_identity': ['G', 'U'], 'layout': 'normal', 'keywords': []}
    cmd = dict(base, id='cmd', name='Control Commander', type_line='Legendary Creature — Elf',
               oracle_text='Whenever a land you control enters, create a Food token.')
    reminder_only = dict(base, id='rem', name='Reminder Only', type_line='Creature — Bear',
                         oracle_text='Flying (This creature can\'t be blocked except by creatures with flying.)')
    wrong_type = dict(base, id='sorc', name='Wrong Type Sorcery', type_line='Sorcery', oracle_text='Draw a card.')
    no_food_cost = dict(base, id='nofood', name='No Food Cost', type_line='Creature — Bear',
                        oracle_text='{T}: Add {G}.')
    pool = [cmd, reminder_only, wrong_type, no_food_cost]
    profiles = {c['id']: R.extract(c) for c in pool}
    edges = R.resolve(profiles)
    total = sum(len(edges[t]) for t in R.RELATION_TYPES)
    # The commander's land trigger has no produced land: no land enters from any card here, so no synergy is expected.
    return {'synthetic_pool_edges': total, 'expected': 0, 'passed': total == 0}


if __name__ == '__main__':
    oracle = sys.argv[1]
    out = sys.argv[2]
    rep = run(oracle)
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(rep, fh, indent=1, ensure_ascii=False)
    for row in rep['benchmarks']:
        if 'error' in row:
            print(row); continue
        print(row['commander'], '| pool', row['pool_size'], '| incident', row['edges_incident_to_commander'],
              '| expected ok', all(row['expected_types_present'].values()) if row['expected_types_present'] else 'n/a',
              '| chains', row['chains_len_2_3'], '| unknown-dep', row['unknown_dependent_edges'])
    print('controls', rep['controls'], '| total seconds', rep['total_seconds'])
