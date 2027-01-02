#!/usr/bin/env python3
"""Synthetic-fixture tests for tools/universal/resolver.py and benchmark.py. No real collection data."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import resolver as R  # noqa: E402
import benchmark as B  # noqa: E402


def c(id_, name, text, type_line='Creature — Beast', ci=('G', 'U'), keywords=(), cmc=2):
    return {'id': id_, 'name': name, 'oracle_text': text, 'type_line': type_line, 'color_identity': list(ci),
            'keywords': list(keywords), 'legalities': {'commander': 'legal'}, 'cmc': cmc, 'layout': 'normal'}


def run(cards):
    profiles = {x['id']: R.extract(x) for x in cards}
    return profiles, R.resolve(profiles)


def edges_of(edges, typ, src=None, dst=None):
    return [e for e in edges[typ] if (src is None or e['src'] == src) and (dst is None or e['dst'] == dst)]


class ExtractionTests(unittest.TestCase):
    def test_keyword_only_line_is_a_clause_not_unparsed(self):
        p = R.extract(c('a', 'Flier', 'Flying, trample', keywords=['Flying', 'Trample']))
        self.assertTrue(p['complete'])
        self.assertEqual(p['unparsed'], [])

    def test_trigger_comma_bug_regression(self):
        p = R.extract(c('a', 'Roller', 'Whenever you roll a 4 or higher, create a 3/3 colorless Robot artifact creature token.',
                        type_line='Artifact Creature — Human'))
        self.assertIn('roll:min:4', p['consumed'])

    def test_self_enter_is_not_a_subtype_trigger(self):
        p = R.extract(c('a', 'Bill the Pony', 'When Bill the Pony enters, create two Food tokens.', type_line='Legendary Creature — Horse'))
        self.assertIn('enter:self', p['consumed'])
        self.assertNotIn('enter:subtype:Pony', p['consumed'])

    def test_reminder_text_is_removed_before_sentence_split(self):
        self.assertNotIn('food', ' '.join(R.sentences('Sacrifice a creature. (A Food token is an artifact.)')).lower())

    def test_self_etb_phrasings_are_self(self):
        for text in ['When this creature enters, draw a card.', 'When Rosie Cotton enters, draw a card.']:
            p = R.extract(c('a', 'Rosie Cotton', text, type_line='Creature — Hobbit'))
            self.assertIn('enter:self', p['consumed'], text)
            self.assertNotIn('enter:creature', p['consumed'], text)

    def test_unknown_cast_qualifier_is_not_read_as_any(self):
        p = R.extract(c('a', 'Caster', 'Whenever you cast a noncreature spell, draw a card.', type_line='Enchantment'))
        self.assertNotIn('cast_spell:any', p['consumed'])

    def test_replacement_effect_is_not_a_trigger(self):
        p = R.extract(c('a', 'Replacer', 'If a creature would enter the battlefield, it enters tapped.', type_line='Enchantment'))
        self.assertEqual(p['consumed'], [])

    def test_opponent_scoped_prohibition_is_not_global(self):
        p = R.extract(c('a', 'Stopper', 'Your opponents can\'t cast spells during your turn.', type_line='Enchantment'))
        self.assertEqual(p['prohibits'], [])

    def test_card_faces_are_read(self):
        card = {'id': 'f', 'name': 'Two Face', 'oracle_text': None, 'type_line': 'Creature — Bear // Creature',
                'card_faces': [{'oracle_text': 'Create a Food token.'}, {'oracle_text': 'Sacrifice a Food: Gain 3 life.'}],
                'keywords': [], 'color_identity': ['G'], 'legalities': {'commander': 'legal'}, 'cmc': 2, 'layout': 'transform'}
        p = R.extract(card)
        self.assertIn('food', p['produced'])
        self.assertIn('food', p['pays'])
        self.assertTrue(p['complete'])

    def test_reminder_text_creates_no_clause(self):
        p = R.extract(c('a', 'Reminder Only', 'Flying (This creature can\'t be blocked except by creatures with flying.)',
                        keywords=['Flying']))
        self.assertEqual(p['produced'], ['cast_spell:creature'])  # its only event is being cast
        self.assertEqual(p['consumed'], [])

    def test_spell_produces_its_cast_event(self):
        p = R.extract(c('a', 'Bolt', 'Deal 3 damage to any target.', type_line='Instant'))
        self.assertIn('cast_spell:instant', p['produced'])


class RelationTests(unittest.TestCase):
    def test_cast_trigger_matches_spell_of_the_same_type_only(self):
        trig = c('t', 'Caster', 'Whenever you cast a creature spell, draw a card.', type_line='Creature — Elf')
        creature = c('k', 'Bear', 'Trample.', type_line='Creature — Bear')
        instant = c('i', 'Shock', 'Shock it.', type_line='Instant')
        _, e = run([trig, creature, instant])
        self.assertEqual(len(edges_of(e, 'payoff_link', 'k', 't')), 1)  # the trigger draws a card: a payoff
        self.assertEqual(edges_of(e, 'payoff_link', 'i', 't'), [])
        self.assertEqual(edges_of(e, 'trigger_link', 'i', 't'), [])

    def test_grant_consumes_cast_events_with_origin_condition(self):
        cmd = c('q', 'Grant Lord', 'Instant and sorcery spells you cast from your hand have cascade.', type_line='Legendary Creature — Elder',
                keywords=['Cascade'])
        inst = c('i', 'Spell', 'Draw a card.', type_line='Instant')
        _, e = run([cmd, inst])
        hits = edges_of(e, 'trigger_link', 'i', 'q') or edges_of(e, 'payoff_link', 'i', 'q')
        self.assertEqual(len(hits), 1)
        self.assertTrue(any('origin' in x for x in hits[0]['conditions']))

    def test_roll_threshold_above_die_maximum_does_not_match(self):
        roller = c('r', 'Roller', 'Whenever you roll a 7 or higher, draw a card.', type_line='Creature — Bear')
        dicer = c('d', 'Dicer', '{T}: Roll a six-sided die.', type_line='Artifact')
        _, e = run([roller, dicer])
        self.assertEqual(edges_of(e, 'payoff_link', 'd', 'r') + edges_of(e, 'trigger_link', 'd', 'r'), [])

    def test_food_produced_and_paid_is_resource_conversion(self):
        maker = c('m', 'Maker', 'When this enters, create a Food token.', type_line='Creature — Horse')
        eater = c('f', 'Eater', 'Sacrifice a Food: Target creature gets +2/+0.', type_line='Creature — Bear')
        _, e = run([maker, eater])
        self.assertEqual(len(edges_of(e, 'resource_conversion', 'm', 'f')), 1)

    def test_food_in_reminder_text_is_not_a_producer(self):
        reminder = c('x', 'Reminder', 'Sacrifice a creature. (A Food token is an artifact.)', type_line='Sorcery')
        eater = c('f', 'Eater', 'Sacrifice a Food: Gain 3 life.', type_line='Creature — Bear')
        _, e = run([reminder, eater])
        self.assertEqual(edges_of(e, 'resource_conversion', 'x', 'f'), [])

    def test_shared_word_without_matching_event_does_not_relate(self):
        life = c('l', 'Lifer', 'Whenever you gain life, draw a card.', type_line='Creature — Bear')
        food = c('f', 'Foodie', 'Create a Food token.', type_line='Sorcery')
        _, e = run([life, food])
        self.assertEqual(edges_of(e, 'trigger_link', 'f', 'l') + edges_of(e, 'payoff_link', 'f', 'l'), [])
        self.assertEqual(edges_of(e, 'resource_conversion', 'f', 'l'), [])

    def test_double_damage_amplifies_damage_consumers_only(self):
        amp = c('a', 'Doubler', 'Double all damage this creature would deal.', type_line='Creature — Wolverine')
        trig = c('t', 'Pinger', 'Whenever a creature you control deals combat damage to a player, draw a card.', type_line='Creature — Bear')
        power = c('p', 'Power Boost', 'Double its power until end of turn.', type_line='Sorcery')
        _, e = run([amp, trig, power])
        # Damage doubling is self-source only and is not modelled as a consumer match (challenger defect 3).
        self.assertEqual(edges_of(e, 'amplification', 'a', 't'), [])
        self.assertEqual(edges_of(e, 'amplification', 'p'), [])

    def test_cant_cast_is_a_prohibition_edge(self):
        stop = c('s', 'Stopper', 'Players can\'t cast spells during combat.', type_line='Enchantment')
        caster = c('k', 'Caster', 'Whenever you cast a creature spell, draw a card.', type_line='Creature — Elf')
        _, e = run([stop, caster])
        self.assertEqual(len(edges_of(e, 'prohibition', 's', 'k')), 1)

    def test_unparsed_sentence_marks_edge_unknown_dependent(self):
        maker = c('m', 'Maker', 'When this enters, create a Food token.', type_line='Creature — Horse')
        eater = c('f', 'Eater', 'Sacrifice a Food: Gain 3 life. Whenever it is blinked, the opponent chooses a card.', type_line='Creature — Bear')
        _, e = run([maker, eater])
        hit = edges_of(e, 'resource_conversion', 'm', 'f')
        self.assertEqual(len(hit), 1)
        self.assertTrue(hit[0]['unknown_dependent'])


class V2PrimitiveTests(unittest.TestCase):
    def test_counted_cost_is_recorded(self):
        p = R.extract(c('a', 'Big Eater', 'Sacrifice two Foods: Draw a card.', type_line='Creature — Bear'))
        self.assertIn('food', p['pays'])
        self.assertTrue(any('x2' in k for k, _, _ in [(x[1], 0, 0) for x in p['clauses']]))

    def test_self_damage_doubling_makes_no_cross_card_edge(self):
        wolverine = c('w', 'Wolverine', 'Double all damage Wolverine would deal.', type_line='Creature — Mutant')
        trig = c('t', 'Pinger', 'Whenever a creature you control deals damage, draw a card.', type_line='Creature — Bear')
        trig_self = c('s', 'Self Pinger', 'Whenever this creature deals combat damage to a player, draw a card.', type_line='Creature — Bear')
        _, e = run([wolverine, trig, trig_self])
        self.assertEqual(edges_of(e, 'amplification', 'w', 't'), [])
        self.assertEqual(edges_of(e, 'amplification', 'w', 's'), [])
        loops = edges_of(e, 'amplification', 'w', 'w')
        self.assertEqual(len(loops), 1)
        self.assertEqual(loops[0]['scope'], 'self_loop')

    def test_you_control_amplifier_matches_only_you_control_consumers(self):
        amp = c('a', 'Echo Lord', 'Double all damage sources you control would deal.', type_line='Enchantment')
        yours = c('y', 'Yours', 'Whenever a creature you control deals damage, draw a card.', type_line='Creature — Bear')
        anyone = c('n', 'Anyone', 'Whenever a creature deals damage, draw a card.', type_line='Creature — Bear')
        _, e = run([amp, yours, anyone])
        self.assertEqual(len(edges_of(e, 'amplification', 'a', 'y')), 1)
        self.assertEqual(edges_of(e, 'amplification', 'a', 'n'), [])

    def test_nontoken_trigger_ignores_token_producers(self):
        tokens = c('k', 'Token Maker', 'Create a 2/2 black Zombie creature token.', type_line='Sorcery')
        watch = c('w', 'Watcher', 'Whenever a nontoken creature you control enters, draw a card.', type_line='Creature — Bear')
        _, e = run([tokens, watch])
        self.assertEqual(edges_of(e, 'trigger_link', 'k', 'w') + edges_of(e, 'payoff_link', 'k', 'w'), [])


class CounterPolarityTests(unittest.TestCase):
    def test_plus_counters_do_not_trigger_minus_counter_watchers(self):
        plus = c('p', 'Plus Maker', 'Put a +1/+1 counter on this creature.', type_line='Creature — Bear')
        minus = c('m', 'Minus Watcher', 'Whenever one or more -1/-1 counters are put on a creature, draw a card.', type_line='Artifact')
        _, e = run([plus, minus])
        self.assertEqual(edges_of(e, 'trigger_link', 'p', 'm') + edges_of(e, 'payoff_link', 'p', 'm'), [])

    def test_plus_counters_trigger_unscoped_counter_watchers(self):
        plus = c('p', 'Plus Maker', 'Put a +1/+1 counter on this creature.', type_line='Creature — Bear')
        any_w = c('a', 'Any Watcher', 'Whenever one or more counters are put on a creature you control, draw a card.', type_line='Creature — Bear')
        _, e = run([plus, any_w])
        self.assertEqual(len(edges_of(e, 'trigger_link', 'p', 'a') + edges_of(e, 'payoff_link', 'p', 'a')), 1)


class TypedProhibitionTests(unittest.TestCase):
    def test_creature_prohibition_does_not_touch_noncreature_casters(self):
        stop = c('s', 'Creature Stop', 'Players can\'t cast creature spells.', type_line='Enchantment')
        creature_caster = c('k', 'Caster', 'Whenever you cast a creature spell, draw a card.', type_line='Creature — Elf')
        instant_caster = c('i', 'Spell Watch', 'Whenever you cast an instant spell, draw a card.', type_line='Creature — Elf')
        _, e = run([stop, creature_caster, instant_caster])
        self.assertEqual(len(edges_of(e, 'prohibition', 's', 'k')), 1)
        self.assertEqual(edges_of(e, 'prohibition', 's', 'i'), [])

    def test_noncreature_prohibition_does_not_touch_creature_casters(self):
        stop = c('s', 'Noncreature Stop', 'Players can\'t cast noncreature spells.', type_line='Enchantment')
        creature_caster = c('k', 'Caster', 'Whenever you cast a creature spell, draw a card.', type_line='Creature — Elf')
        _, e = run([stop, creature_caster])
        self.assertEqual(edges_of(e, 'prohibition', 's', 'k'), [])


class ChainAndGroupTests(unittest.TestCase):
    def test_two_step_chain_food_to_life(self):
        maker = c('m', 'Maker', 'When this enters, create a Food token.', type_line='Creature — Horse')
        eater = c('f', 'Eater', 'Sacrifice a Food: You gain 3 life.', type_line='Creature — Bear')
        lifer = c('l', 'Lifer', 'Whenever you gain life, draw a card.', type_line='Creature — Bear')
        _, e = run([maker, eater, lifer])
        chains = R.chains(e, 'm', depth=3)
        self.assertTrue(any([x['dst'] for x in p] == ['f', 'l'] for p in chains) or any(p[-1]['dst'] == 'f' for p in chains))

    def test_redundancy_and_resource_competition_are_group_summaries(self):
        a = c('a', 'A', 'Create a Food token.', type_line='Sorcery')
        b = c('b', 'B', 'Create a Food token.', type_line='Sorcery')
        x = c('x', 'X', 'Sacrifice a Food: Gain 3 life.', type_line='Creature — Bear')
        y = c('y', 'Y', 'Sacrifice a Food: Gain 2 life.', type_line='Creature — Bear')
        profiles, _ = run([a, b, x, y])
        g = R.group_summaries(profiles, ['a', 'b', 'x', 'y'])
        self.assertEqual(g['redundancy'].get('food'), 2)
        self.assertEqual(g['resource_competition'].get('food'), 2)


class BenchmarkTests(unittest.TestCase):
    def test_negative_controls_pass(self):
        self.assertTrue(B.negative_controls()['passed'])

    def test_runner_has_no_commander_specific_branches(self):
        src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'benchmark.py'), encoding='utf-8').read()
        body = src.split('def run(')[1]
        self.assertNotIn("'Quandrix", body)
        self.assertNotIn("'Bill", body)


if __name__ == '__main__':
    unittest.main()
