#!/usr/bin/env python3
"""Functional mechanic definitions layered over the universal registry.

Every registry entry gets a record. Entries with a hand-authored functional definition carry status 'defined';
all others carry status 'unspecified' and no functional claims. Common game operations (tokens, copying, rolling,
damage modification, casting origins) are added as 'op:' entries. Formal rule references come from the registry or
the Comprehensive Rules; 'strategic-inference' is used for anything that is a modelling choice, not a rules fact.
"""
import argparse
import json
import os

SCHEMA = 'universal-functional-definitions/1'

def _d(id_, label, kind, rule_refs, **props):
    base = {
        'id': id_, 'label': label, 'kind': kind, 'status': 'defined', 'rule_refs': rule_refs,
        'consumed_events': [], 'produced_events': [], 'required_resources': [], 'produced_resources': [],
        'source_restrictions': [], 'zone_restrictions': [], 'timing': [], 'card_types': [],
        'preconditions': [], 'state_changes': [], 'evidence': 'rules-cited' if rule_refs else 'catalog-only',
        'verification': 'formal-rule-text' if rule_refs else 'unverified',
    }
    base.update(props)
    return base

# Hand-authored definitions. Each reflects the rules text it cites; none is engine-tested.
DEFINED = [
    _d('keyword-ability:cascade', 'Cascade', 'formal-rule', ['702.85a'],
       consumed_events=['cast_spell'], produced_events=['cast_without_paying'],
       zone_restrictions=['library->exile->cast'], timing=['on_cast_trigger'],
       card_types=['spell'], preconditions=['spell is cast'],
       state_changes=['exile cards until a nonland card costing less is exiled', 'cast it free'],
       strategic_note='Cascade hits are cheaper cards from the library; quality depends on pool and curve.'),
    _d('keyword-ability:storm', 'Storm', 'formal-rule', ['702.40a'],
       consumed_events=['cast_spell'], produced_events=['copy_spell'],
       timing=['on_cast_trigger'], card_types=['spell'],
       state_changes=['copy once for each other spell cast this turn']),
    _d('keyword-ability:flying', 'Flying', 'formal-rule', ['702.9'], card_types=['creature'],
       state_changes=['can be blocked only by flying or reach']),
    _d('keyword-ability:trample', 'Trample', 'formal-rule', ['702.19'], card_types=['creature'],
       state_changes=['excess combat damage assigned to player or planeswalker']),
    _d('keyword-ability:rampage', 'Rampage', 'formal-rule', ['702.23'], card_types=['creature'],
       consumed_events=['become_blocked'], state_changes=['+N/+N for each blocker beyond the first']),
    _d('keyword-ability:convoke', 'Convoke', 'formal-rule', ['702.51'], card_types=['spell'],
       required_resources=['creature'], state_changes=['tap creatures to pay']),
    _d('ability-word:landfall', 'Landfall', 'strategic-inference', [],
       consumed_events=['enter_battlefield_land'], timing=['on_enter_trigger'], card_types=['any'],
       source_restrictions=['land you control'],
       strategic_note='Ability word: no rules meaning of its own. Defined by its trigger condition.'),
    _d('keyword-action:fight', 'Fight', 'formal-rule', ['701.14'], card_types=['any'],
       produced_events=['damage_dealt'], state_changes=['each creature deals damage equal to its power to the other']),
    _d('keyword-action:regenerate', 'Regenerate', 'formal-rule', ['701.19'], card_types=['permanent'],
       produced_events=['regeneration_shield'], timing=['activated'], state_changes=['replace destruction with tap and removal']),
    _d('keyword-action:food', 'Food', 'formal-rule', ['111.10'], produced_resources=['food'],
       card_types=['token'], state_changes=['Food token: sacrifice for life gain']),
    _d('keyword-action:treasure', 'Treasure', 'formal-rule', ['111.10'], produced_resources=['treasure'],
       card_types=['token'], state_changes=['Treasure token: sacrifice for one mana of any colour']),
    _d('keyword-action:investigate', 'Investigate', 'formal-rule', ['701.36'], produced_resources=['clue'],
       produced_events=['create_token'], card_types=['any']),
    _d('keyword-action:mill', 'Mill', 'formal-rule', ['701.17'], produced_events=['card_to_graveyard'],
       state_changes=['put top cards of library into graveyard']),
    _d('keyword-action:sacrifice', 'Sacrifice', 'formal-rule', ['701.21'], consumed_events=['sacrifice_request'],
       produced_events=['die_or_leave'], required_resources=['permanent'],
       state_changes=['permanent moves to graveyard from battlefield']),
    _d('keyword-action:explore', 'Explore', 'formal-rule', ['701.40'], produced_events=['reveal_top_card'],
       state_changes=['land to hand, else +1/+1 counter']),
    _d('keyword-action:proliferate', 'Proliferate', 'formal-rule', ['701.34'], consumed_events=['counter_present'], required_resources=['counter'],
       state_changes=['add one counter of each kind already there']),
    _d('rules-section:rolling-a-die', 'Rolling a die', 'formal-rule', ['706.1'], produced_events=['die_roll'],
       card_types=['any'], state_changes=['result is the rolled value']),
    _d('rules-section:copying-objects', 'Copying objects', 'formal-rule', ['707.10'],
       consumed_events=['trigger_or_spell'], produced_events=['copy_ability', 'copy_spell'],
       state_changes=['a copy of a spell is not cast (707.10); a copy of an ability is not activated'],
       strategic_note='Copy of a triggered ability multiplies the trigger; copy of a spell does not count as a cast.'),
    _d('keyword-action:cast', 'Casting spells', 'formal-rule', ['601.2'], consumed_events=['cast_spell_origin'],
       produced_events=['cast_spell'], zone_restrictions=['hand', 'graveyard', 'exile', 'library'],
       timing=['sorcery-or-instant speed by type']),
    _d('rules-section:counters', 'Counters', 'formal-rule', ['122'], produced_resources=['counter'],
       state_changes=['counters are placed, removed, and proliferated']),
]

# Common game operations that are not registry keyword entries. Each is a functional node for the resolver.
OPERATIONS = [
    _d('op:create_token', 'Create token', 'common-operation', ['111.1'], produced_events=['create_token'],
       card_types=['any'], state_changes=['token enters the battlefield']),
    _d('op:gain_life', 'Gain life', 'common-operation', ['119.3'], produced_events=['gain_life'], card_types=['any']),
    _d('op:draw_card', 'Draw a card', 'common-operation', ['121.1'], produced_events=['draw_card'], card_types=['any']),
    _d('op:double_damage', 'Double damage', 'strategic-inference', [], consumed_events=['damage_dealt'],
       produced_events=['damage_dealt_modified'], state_changes=['the damage event is doubled']),
    _d('op:copy_triggered_ability', 'Copy a triggered ability', 'common-operation', ['707.10'],
       consumed_events=['trigger'], produced_events=['copy_ability'],
       state_changes=['one extra trigger with the same source']),
    _d('op:cast_from_origin', 'Cast from a non-hand origin', 'common-operation', ['601.2'],
       consumed_events=['cast_spell_origin'], produced_events=['cast_spell'],
       zone_restrictions=['exile', 'graveyard', 'library']),
    _d('op:enter_battlefield', 'Enter the battlefield', 'common-operation', ['603.6a'],
       produced_events=['enter_battlefield'], card_types=['any']),
    _d('op:return_from_graveyard', 'Return from graveyard to battlefield', 'common-operation', ['400.7'],
       produced_events=['enter_battlefield'],
       zone_restrictions=['graveyard->battlefield']),
    _d('op:toughness_as_damage', 'Assign combat damage equal to toughness', 'strategic-inference', ['510.1'],
       consumed_events=['combat_damage'], state_changes=['damage amount uses toughness instead of power']),
]

import sys as _sys
_sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import families as _families  # noqa: E402

DEFINED_BY_ID = {d['id']: d for d in DEFINED + OPERATIONS}
# Family rows fill in definitions that the hand-authored list does not already cover.
_FAMILY_ROWS_BUILT = False


def _merge_families(registry_path, cr_path):
    global _FAMILY_ROWS_BUILT
    reg = json.load(open(registry_path, encoding='utf-8'))
    ids = {e['id'] for e in reg['entries']}
    labels = {e['id']: e['label'] for e in reg['entries']}
    fam = _families.defined_rows(ids, labels, cr_path)
    for rid, row in fam.items():
        DEFINED_BY_ID.setdefault(rid, row)
    _FAMILY_ROWS_BUILT = True



def build(registry_path, out_path, cr_path=None):
    if cr_path is None:
        cr_path = os.path.join(os.path.dirname(__file__), '..', '..', 'research', 'universal', 'cr.txt')
    _merge_families(registry_path, cr_path)
    reg = json.load(open(registry_path, encoding='utf-8'))
    entries = []
    for e in reg['entries']:
        if e['id'] in DEFINED_BY_ID:
            entries.append(DEFINED_BY_ID[e['id']])
        else:
            entries.append({'id': e['id'], 'label': e['label'], 'kind': e['kind'], 'status': 'unspecified',
                            'rule_refs': e.get('cr_rules') or [], 'evidence': e.get('verification'),
                            'note': 'No functional definition yet. No functional claims are made.'})
    for op in OPERATIONS:
        if op['id'] not in {x['id'] for x in entries}:
            entries.append(op)
    registry_ids = {e['id'] for e in reg['entries']}
    defined = sum(1 for x in entries if x['status'] == 'defined' and x['id'] in registry_ids)
    out = {
        'schema': SCHEMA,
        'registry_entries': len(reg['entries']),
        'defined': defined,
        'unspecified': len(reg['entries']) - defined,
        'common_operations_defined': sum(1 for x in OPERATIONS if x['status'] == 'defined' and x['id'] not in registry_ids),
        'defined_fraction_of_registry': round(defined / len(reg['entries']), 4),
        'entries': entries,
    }
    with open(out_path, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, indent=1, ensure_ascii=False)
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--registry', default=os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'universal', 'registry.v1.json'))
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'universal', 'functional.v1.json'))
    ap.add_argument('--cr', required=True, help='Comprehensive Rules text file (scratch; not committed)')
    a = ap.parse_args()
    r = build(a.registry, a.out, a.cr)
    print(json.dumps({k: v for k, v in r.items() if k != 'entries'}, indent=1))
