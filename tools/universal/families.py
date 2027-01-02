#!/usr/bin/env python3
"""Functional families: shared primitives for groups of keyword abilities.

Each family fixes the shared functional shape (consumed/produced events, resources, restrictions, state changes).
A row maps one registry entry to a family and a formal rule number. Build-time validation checks that:
  - the registry id exists,
  - the cited rule number exists in the Comprehensive Rules text (scratch cr.txt),
  - the cited rule heading's name shares its leading word with the registry label (or the row gives an alias).
Defined entries carry family, rule_refs, evidence 'rules-cited' and verification 'formal-rule-text'.
Nothing here is engine-verified.
"""
import re

FAMILIES = {
    'evasion': dict(consumed_events=['declare_blockers'], state_changes=['restricts which creatures may block this creature'],
                    card_types=['creature'], zone_restrictions=['battlefield'], timing=['declare blockers step']),
    'blocking_modifier': dict(consumed_events=['declare_blockers'], state_changes=['changes which creatures may block'],
                              card_types=['creature'], zone_restrictions=['battlefield'], timing=['declare blockers step']),
    'combat_damage': dict(consumed_events=['combat_damage'], produced_events=['damage_modified'], card_types=['creature'],
                          zone_restrictions=['battlefield'], timing=['combat damage step']),
    'combat_trigger': dict(consumed_events=['attack_or_block'], produced_events=['stat_change_until_eot'], card_types=['creature'],
                           zone_restrictions=['battlefield'], timing=['declare attackers or blockers step']),
    'counter_placement': dict(produced_events=['counter_placed'], required_resources=['counter'], card_types=['creature'],
                              zone_restrictions=['battlefield'], state_changes=['adds +1/+1 or other counters']),
    'cast_alternative': dict(consumed_events=['cast_spell'], produced_events=['cast_with_alternative_cost'],
                             required_resources=['alternative cost'], card_types=['spell'],
                             state_changes=['spell may be cast for an alternative cost or from another zone']),
    'cast_cost_modifier': dict(consumed_events=['cast_spell'], produced_events=['cast_with_option'],
                               required_resources=['additional mana or cost'], card_types=['spell'],
                               state_changes=['cast cost or effect changed by an option the caster chooses']),
    'cost_reduction': dict(consumed_events=['cast_spell'], produced_events=['cost_reduced'],
                           required_resources=['generic mana'], state_changes=['reduces generic cost of the spell']),
    'zone_recursion': dict(consumed_events=['zone_change'], produced_events=['enter_battlefield', 'cast_from_graveyard'],
                           zone_restrictions=['graveyard->battlefield or graveyard->stack'], card_types=['any'],
                           state_changes=['card returns from graveyard or exile']),
    'sacrifice_payment': dict(consumed_events=['sacrifice_request'], produced_events=['die_or_leave'],
                              required_resources=['permanent to sacrifice'], card_types=['creature'],
                              state_changes=['sacrifice used as cost or on-entry effect']),
    'protection_targeting': dict(consumed_events=['targeting'], state_changes=['restricts targeting or damage or destruction'],
                                 card_types=['any'], zone_restrictions=['battlefield']),
    'token_creation': dict(produced_events=['create_token'], card_types=['any'], zone_restrictions=['battlefield'],
                           state_changes=['creates a token or tokens']),
    'landwalk': dict(consumed_events=['declare_blockers'], state_changes=['unblockable while defending player controls a matching land'],
                     card_types=['creature'], zone_restrictions=['battlefield']),
    'cycling': dict(consumed_events=['discard_request'], produced_events=['draw_card'], required_resources=['cycling cost'],
                    zone_restrictions=['hand->graveyard'], card_types=['card in hand'],
                    state_changes=['card discarded to draw a card']),
    'static_characteristic': dict(card_types=['any'], zone_restrictions=['battlefield'],
                                  state_changes=['changes a characteristic or rule for this object']),
    'death_or_leave_trigger': dict(consumed_events=['die_or_leave'], produced_events=['zone_change'], card_types=['creature'],
                                   zone_restrictions=['battlefield->graveyard']),
    'damage_survival': dict(consumed_events=['destruction_or_lethal_damage'], produced_events=['replacement_shield'],
                            card_types=['creature'], zone_restrictions=['battlefield'],
                            state_changes=['replaces destruction or lethal damage']),
    'copy': dict(consumed_events=['cast_spell'], produced_events=['copy_created'], card_types=['spell'],
                 state_changes=['creates copies that are not cast']),
}

# (registry id, family, CR number, optional note)
ROWS = [
    # evasion and blocking
    ('keyword-ability:flying', 'evasion', '702.9', None),
    ('keyword-ability:fear', 'evasion', '702.36', None),
    ('keyword-ability:intimidate', 'evasion', '702.13', None),
    ('keyword-ability:menace', 'evasion', '702.111', None),
    ('keyword-ability:skulk', 'evasion', '702.118', None),
    ('keyword-ability:shadow', 'evasion', '702.28', None),
    ('keyword-ability:horsemanship', 'evasion', '702.31', None),
    ('keyword-ability:reach', 'blocking_modifier', '702.17', None),
    ('keyword-ability:defender', 'blocking_modifier', '702.3', 'prevents attacking'),
    ('keyword-ability:landwalk', 'landwalk', '702.14', None),
    ('keyword-ability:islandwalk', 'landwalk', '702.14', None),
    ('keyword-ability:swampwalk', 'landwalk', '702.14', None),
    ('keyword-ability:forestwalk', 'landwalk', '702.14', None),
    ('keyword-ability:mountainwalk', 'landwalk', '702.14', None),
    ('keyword-ability:plainswalk', 'landwalk', '702.14', None),
    ('keyword-ability:desertwalk', 'landwalk', '702.14', None),
    ('keyword-ability:nonbasic-landwalk', 'landwalk', '702.14', None),
    ('keyword-ability:legendary-landwalk', 'landwalk', '702.14', None),
    # combat damage and combat modifiers
    ('keyword-ability:trample', 'combat_damage', '702.19', None),
    ('keyword-ability:first-strike', 'combat_damage', '702.7', None),
    ('keyword-ability:double-strike', 'combat_damage', '702.4', None),
    ('keyword-ability:deathtouch', 'combat_damage', '702.2', None),
    ('keyword-ability:lifelink', 'combat_damage', '702.15', None),
    ('keyword-ability:wither', 'combat_damage', '702.80', None),
    ('keyword-ability:infect', 'combat_damage', '702.90', None),
    ('keyword-ability:toxic', 'combat_damage', '702.164', None),
    ('keyword-ability:poisonous', 'combat_damage', '702.70', None),
    ('keyword-ability:ingest', 'combat_damage', '702.115', None),
    ('keyword-ability:vigilance', 'combat_damage', '702.20', 'attacking does not tap'),
    ('keyword-ability:battle-cry', 'combat_trigger', '702.91', None),
    ('keyword-ability:rampage', 'combat_trigger', '702.23', None),
    ('keyword-ability:bushido', 'combat_trigger', '702.45', None),
    ('keyword-ability:flanking', 'combat_trigger', '702.25', None),
    ('keyword-ability:provoke', 'combat_trigger', '702.39', None),
    ('keyword-ability:melee', 'combat_trigger', '702.121', None),
    ('keyword-ability:afflict', 'combat_trigger', '702.130', None),
    ('keyword-ability:exalted', 'combat_trigger', '702.83', None),
    ('keyword-ability:training', 'combat_trigger', '702.149', None),
    ('keyword-ability:mentor', 'combat_trigger', '702.134', None),
    ('keyword-ability:enlist', 'combat_trigger', '702.154', None),
    ('keyword-ability:undaunted', 'cost_reduction', '702.125', None),
    ('keyword-ability:prowess', 'combat_trigger', '702.108', 'cast-triggered stat change'),
    # counters and growth
    ('keyword-ability:modular', 'counter_placement', '702.43', None),
    ('keyword-ability:evolve', 'counter_placement', '702.100', None),
    ('keyword-ability:outlast', 'counter_placement', '702.107', None),
    ('keyword-ability:fabricate', 'counter_placement', '702.123', None),
    ('keyword-ability:graft', 'counter_placement', '702.58', None),
    ('keyword-ability:renown', 'counter_placement', '702.112', None),
    ('keyword-ability:bloodthirst', 'counter_placement', '702.54', None),
    ('keyword-ability:level-up', 'counter_placement', '702.87', None),
    ('keyword-ability:increment', 'counter_placement', '702.191', None),
    ('keyword-ability:ravenous', 'counter_placement', '702.156', None),
    ('keyword-ability:backup', 'counter_placement', '702.165', None),
    ('keyword-ability:fading', 'counter_placement', '702.32', None),
    ('keyword-ability:vanishing', 'counter_placement', '702.63', None),
    ('keyword-ability:persist', 'damage_survival', '702.79', None),
    ('keyword-ability:undying', 'damage_survival', '702.93', None),
    ('keyword-ability:umbra-armor', 'damage_survival', '702.89', None),
    # alternative casting and zone-based casting
    ('keyword-ability:flashback', 'cast_alternative', '702.34', None),
    ('keyword-ability:madness', 'cast_alternative', '702.35', None),
    ('keyword-ability:evoke', 'cast_alternative', '702.74', None),
    ('keyword-ability:dash', 'cast_alternative', '702.109', None),
    ('keyword-ability:blitz', 'cast_alternative', '702.152', None),
    ('keyword-ability:bestow', 'cast_alternative', '702.103', None),
    ('keyword-ability:surge', 'cast_alternative', '702.117', None),
    ('keyword-ability:spectacle', 'cast_alternative', '702.137', None),
    ('keyword-ability:overload', 'cast_alternative', '702.96', None),
    ('keyword-ability:prototype', 'cast_alternative', '702.160', None),
    ('keyword-ability:miracle', 'cast_alternative', '702.94', None),
    ('keyword-ability:foretell', 'cast_alternative', '702.143', None),
    ('keyword-ability:plot', 'cast_alternative', '702.170', None),
    ('keyword-ability:suspend', 'cast_alternative', '702.62', None),
    ('keyword-ability:escape', 'cast_alternative', '702.138', None),
    ('keyword-ability:ninjutsu', 'cast_alternative', '702.49', 'activated from hand on unblocked attacker'),
    ('keyword-ability:morph', 'cast_alternative', '702.37', None),
    ('keyword-ability:megamorph', 'cast_alternative', '702.37', None),
    ('keyword-ability:disguise', 'cast_alternative', '702.168', None),
    ('keyword-ability:cleave', 'cast_alternative', '702.148', None),
    ('keyword-ability:impending', 'cast_alternative', '702.176', None),
    ('keyword-ability:warp', 'cast_alternative', '702.185', None),
    ('keyword-ability:mayhem', 'cast_alternative', '702.187', None),
    ('keyword-ability:harmonize', 'cast_alternative', '702.180', None),
    ('keyword-ability:web-slinging', 'cast_alternative', '702.188', None),
    ('keyword-ability:awaken', 'cast_alternative', '702.113', None),
    ('keyword-ability:emerge', 'cast_alternative', '702.119', None),
    ('keyword-ability:sneak', 'cast_alternative', '702.190', None),
    ('keyword-ability:freerunning', 'cast_alternative', '702.173', None),
    ('keyword-ability:cycling', 'cycling', '702.29', None),
    ('keyword-ability:landcycling', 'cycling', '702.29', None),
    ('keyword-ability:basic-landcycling', 'cycling', '702.29', None),
    ('keyword-ability:typecycling', 'cycling', '702.29', None),
    ('keyword-ability:forestcycling', 'cycling', '702.29', None),
    ('keyword-ability:islandcycling', 'cycling', '702.29', None),
    ('keyword-ability:swampcycling', 'cycling', '702.29', None),
    ('keyword-ability:mountaincycling', 'cycling', '702.29', None),
    ('keyword-ability:plainscycling', 'cycling', '702.29', None),
    ('keyword-ability:wizardcycling', 'cycling', '702.29', None),
    ('keyword-ability:halflingcycling', 'cycling', '702.29', None),
    ('keyword-ability:slivercycling', 'cycling', '702.29', None),
    ('keyword-ability:affinitycycling', 'cycling', '702.29', None),
    # additional cost and kicker-like options
    ('keyword-ability:kicker', 'cast_cost_modifier', '702.33', None),
    ('keyword-ability:multikicker', 'cast_cost_modifier', '702.33', None),
    ('keyword-ability:buyback', 'cast_cost_modifier', '702.27', None),
    ('keyword-ability:entwine', 'cast_cost_modifier', '702.42', None),
    ('keyword-ability:escalate', 'cast_cost_modifier', '702.120', None),
    ('keyword-ability:spree', 'cast_cost_modifier', '702.172', None),
    ('keyword-ability:replicate', 'copy', '702.56', None),
    ('keyword-ability:conspire', 'copy', '702.78', None),
    ('keyword-ability:splice', 'cast_cost_modifier', '702.47', None),
    ('keyword-ability:squad', 'cast_cost_modifier', '702.157', None),
    ('keyword-ability:casualty', 'sacrifice_payment', '702.153', None),
    ('keyword-ability:bargain', 'sacrifice_payment', '702.166', None),
    ('keyword-ability:offering', 'sacrifice_payment', '702.48', None),
    ('keyword-ability:devour', 'sacrifice_payment', '702.82', None),
    ('keyword-ability:exploit', 'sacrifice_payment', '702.110', None),
    ('keyword-ability:gift', 'cast_cost_modifier', '702.174', None),
    # cost reduction and alternative payment
    ('keyword-ability:affinity', 'cost_reduction', '702.41', None),
    ('keyword-ability:convoke', 'cost_reduction', '702.51', None),
    ('keyword-ability:delve', 'cost_reduction', '702.66', None),
    ('keyword-ability:improvise', 'cost_reduction', '702.126', None),
    ('keyword-ability:assist', 'cost_reduction', '702.132', None),
    # zone recursion
    ('keyword-ability:unearth', 'zone_recursion', '702.84', None),
    ('keyword-ability:embalm', 'zone_recursion', '702.128', None),
    ('keyword-ability:eternalize', 'zone_recursion', '702.129', None),
    ('keyword-ability:encore', 'zone_recursion', '702.141', None),
    ('keyword-ability:dredge', 'zone_recursion', '702.52', None),
    ('keyword-ability:scavenge', 'zone_recursion', '702.97', None),
    ('keyword-ability:aftermath', 'zone_recursion', '702.127', None),
    ('keyword-ability:disturb', 'zone_recursion', '702.146', None),
    ('keyword-ability:jump-start', 'zone_recursion', '702.133', None),
    ('keyword-ability:retrace', 'zone_recursion', '702.81', None),
    ('keyword-ability:recover', 'zone_recursion', '702.59', None),
    ('keyword-ability:haunt', 'zone_recursion', '702.55', None),
    ('keyword-ability:rebound', 'zone_recursion', '702.88', None),
    ('keyword-ability:hideaway', 'zone_recursion', '702.75', None),
    ('keyword-ability:afterlife', 'death_or_leave_trigger', '702.135', None),
    ('keyword-ability:living-weapon', 'token_creation', '702.92', None),
    ('keyword-ability:myriad', 'token_creation', '702.116', None),
    ('keyword-ability:decayed', 'token_creation', '702.147', None),
    ('keyword-ability:ripple', 'cast_alternative', '702.60', 'casts from the top of library without paying its cost'),
    ('keyword-ability:storm', 'copy', '702.40', None),
    ('keyword-ability:gravestorm', 'copy', '702.69', None),
    # protection and targeting
    ('keyword-ability:hexproof', 'protection_targeting', '702.11', None),
    ('keyword-ability:hexproof-from', 'protection_targeting', '702.11', None),
    ('keyword-ability:shroud', 'protection_targeting', '702.18', None),
    ('keyword-ability:ward', 'protection_targeting', '702.21', None),
    ('keyword-ability:protection', 'protection_targeting', '702.16', None),
    ('keyword-ability:indestructible', 'damage_survival', '702.12', None),
    ('keyword-ability:phasing', 'static_characteristic', '702.26', None),
    # static characteristics and rules
    ('keyword-ability:haste', 'static_characteristic', '702.10', None),
    ('keyword-ability:flash', 'static_characteristic', '702.8', None),
    ('keyword-ability:changeling', 'static_characteristic', '702.73', None),
    ('keyword-ability:devoid', 'static_characteristic', '702.114', None),
    ('keyword-ability:partner', 'static_characteristic', '702.124', None),
    ('keyword-ability:companion', 'static_characteristic', '702.139', None),
    ('keyword-ability:compleated', 'static_characteristic', '702.150', None),
    ('keyword-ability:daybound', 'static_characteristic', '702.145', None),
    ('keyword-ability:nightbound', 'static_characteristic', '702.145', None),
    ('keyword-ability:transfigure', 'static_characteristic', '702.71', None),
    ('keyword-ability:mutate', 'static_characteristic', '702.140', None),
    ('keyword-ability:fuse', 'static_characteristic', '702.102', None),
    ('keyword-ability:equip', 'static_characteristic', '702.6', None),
    ('keyword-ability:crew', 'static_characteristic', '702.122', None),
    ('keyword-ability:enchant', 'static_characteristic', '702.5', None),
    ('keyword-ability:fortify', 'static_characteristic', '702.67', None),
    ('keyword-ability:reconfigure', 'static_characteristic', '702.151', None),
    ('keyword-ability:transmute', 'static_characteristic', '702.53', 'tutor by discarding; not cycling'),
    ('keyword-ability:echo', 'static_characteristic', '702.30', None),
    ('keyword-ability:cumulative-upkeep', 'static_characteristic', '702.24', None),
    ('keyword-ability:epic', 'static_characteristic', '702.50', None),
    ('keyword-ability:cipher', 'static_characteristic', '702.99', None),
]

ALIAS_OK = {'702.14', '702.29', '702.37', '702.145', '702.124', '702.11', '702.6', '702.33'}


def _cr_headings(cr_path):
    heads = {}
    for line in open(cr_path, encoding='utf-8'):
        m = re.match(r'^(\d{3}\.\d+)\. (.+?)\s*$', line)
        if m and m.group(1) not in heads:
            heads[m.group(1)] = m.group(2).rstrip('.')
    return heads


def _norm(x):
    return re.sub(r'[^a-z]', '', x.lower())


def validate(registry_ids, labels, cr_path):
    heads = _cr_headings(cr_path)
    problems = []
    for rid, fam, cr, note in ROWS:
        if rid not in registry_ids:
            problems.append(('missing_registry_id', rid))
            continue
        if fam not in FAMILIES:
            problems.append(('unknown_family', rid, fam))
        if cr not in heads:
            problems.append(('cr_not_found', rid, cr))
            continue
        lab = _norm(labels[rid].split()[0]) if labels[rid] else ''
        head = _norm(heads[cr])
        if lab and lab[:5] not in head and cr not in ALIAS_OK:
            problems.append(('cr_name_mismatch', rid, labels[rid], cr, heads[cr]))
    return problems


def defined_rows(registry_ids, labels, cr_path):
    """Returns defined entries for valid rows; raises if validation fails."""
    problems = validate(registry_ids, labels, cr_path)
    if problems:
        raise ValueError('family validation failed: %r' % problems[:20])
    out = {}
    for rid, fam, cr, note in ROWS:
        props = dict(FAMILIES[fam])
        if note:
            props['strategic_note'] = note
        out[rid] = dict(
            id=rid, label=labels[rid], kind='keyword-ability', status='defined', family=fam,
            rule_refs=[cr], evidence='rules-cited', verification='formal-rule-text', **props)
        out[rid].setdefault('consumed_events', [])
        out[rid].setdefault('produced_events', [])
        out[rid].setdefault('required_resources', [])
        out[rid].setdefault('produced_resources', [])
        out[rid].setdefault('source_restrictions', [])
        out[rid].setdefault('zone_restrictions', [])
        out[rid].setdefault('timing', [])
        out[rid].setdefault('card_types', [])
        out[rid].setdefault('preconditions', [])
        out[rid].setdefault('state_changes', [])
    return out
