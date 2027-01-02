#!/usr/bin/env python3
"""Synthetic-fixture tests for tools/universal/strategy.py. No real card data or personal collection is used."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import strategy as S  # noqa: E402

REGISTRY = {'entries': [
    {'id': 'keyword-ability:cascade', 'label': 'Cascade', 'kind': 'keyword-ability', 'cr_rules': ['702.85'], 'verification': 'formal-rule'},
    {'id': 'keyword-ability:flying', 'label': 'Flying', 'kind': 'keyword-ability', 'cr_rules': ['702.9'], 'verification': 'formal-rule'},
    {'id': 'keyword-ability:storm', 'label': 'Storm', 'kind': 'keyword-ability', 'cr_rules': ['702.40'], 'verification': 'formal-rule'},
]}
KW = S.keyword_index(REGISTRY)


def card(name, type_line, text='', ci=('G', 'U'), cmc=2, keywords=(), legal=True, layout='normal', mana_cost=''):
    return {'name': name, 'id': name.lower().replace(' ', '-'), 'oracle_id': name.lower().replace(' ', '-'),
            'type_line': type_line, 'oracle_text': text, 'color_identity': list(ci), 'cmc': cmc,
            'keywords': list(keywords), 'legalities': {'commander': 'legal' if legal else 'banned'},
            'layout': layout, 'mana_cost': mana_cost}


COMMANDER = card('Test Proof', 'Legendary Creature — Elder Dragon',
                 'Flying, trample\nCascade (When you cast this spell, exile cards.)\n'
                 'Instant and sorcery spells you cast from your hand have cascade.',
                 cmc=6, keywords=['Flying', 'Trample', 'Cascade'])
POOL = [
    COMMANDER,
    card('Spell A', 'Instant', cmc=2, mana_cost='{1}{U}'),       # cheap: not a cast supplier for cascade
    card('Spell B', 'Sorcery', cmc=3, mana_cost='{2}{G}'),
    card('Cascade Bear', 'Creature — Beast', 'Cascade', cmc=4, keywords=['Cascade']),
    card('Red Spell', 'Instant', ci=('R',), cmc=1),               # outside identity
    card('Banned Spell', 'Instant', cmc=3, legal=False),          # not legal
    card('Copy Ability', 'Creature — Wizard', 'Whenever you cast a creature spell, copy target triggered ability you control.', cmc=3),
    card('Activated Copier', 'Artifact', 'Tap: Copy target activated ability you control.', cmc=2),
    card('Opponent Copier', 'Creature — Shade', "Whenever a creature an opponent controls enters, copy target triggered ability of that creature.", cmc=3),
    card('Storm Card', 'Sorcery', 'Storm', cmc=4, keywords=['Storm']),
    card('Fixture Ticket', 'Artifact — Attraction', 'Roll: draw a card.', ci=(), cmc=3, layout='attraction'),
    card('Prepared Trio', 'Creature — Bard // Sorcery', 'Prepare.', cmc=3, layout='prepare'),
    card('Gossip Class', 'Enchantment — Class', 'Level 1: Whenever you cast a spell.', cmc=2, layout='class'),
    card('Adventure Card', 'Creature — Halfling // Sorcery — Adventure', 'Adventure.', cmc=3, layout='adventure'),
    card('Source Copier', 'Creature — Shade', 'Whenever you cast a spell, copy target triggered ability from a creature source.', cmc=3),
    card('Forest', 'Basic Land — Forest', ci=(), cmc=0),
    card('Teal Shore', 'Land', 'T: Add {G} or {U}.', ci=('G', 'U'), cmc=0),
]
for i in range(12):
    POOL.append(card(f'Filler Instant {i}', 'Instant', cmc=1 + i % 4, mana_cost='{1}{U}'))


class ProfileTests(unittest.TestCase):
    def test_grant_parsed_with_types_zone_and_rules(self):
        g = S.commander_profile(COMMANDER, KW)['grants']
        self.assertEqual(len(g), 1)
        self.assertEqual(g[0]['keyword'], 'cascade')
        self.assertEqual(sorted(g[0]['types']), ['instant', 'sorcery'])
        self.assertEqual(g[0]['zone'], 'hand')
        self.assertEqual(g[0]['rules'], ['702.85'])

    def test_reminder_text_does_not_create_a_grant(self):
        c = card('Reminder Only', 'Creature — Elf', 'Cascade (Spells you cast have cascade in reminder text.)', keywords=['Cascade'])
        self.assertEqual(S.commander_profile(c, KW)['grants'], [])

    def test_qualified_filter_is_skipped_not_broadened(self):
        c = card('Legend Lord', 'Legendary Creature — Elf', 'Legendary creature spells you cast have flying.', keywords=['Flying'])
        p = S.commander_profile(c, KW)
        self.assertEqual(p['grants'], [])
        self.assertEqual(len(p['skipped']), 1)

    def test_cast_trigger_parsed_and_qualified_trigger_skipped(self):
        plain = card('Trigger Mage', 'Creature — Wizard', 'Whenever you cast an instant or sorcery spell, draw a card.')
        self.assertEqual(len(S.commander_profile(plain, KW)['triggers']), 1)
        qualified = card('Q Mage', 'Creature — Wizard', 'Whenever you cast a spell with mana value 3 or greater, draw a card.')
        self.assertEqual(S.commander_profile(qualified, KW)['triggers'], [])


class PathwayTests(unittest.TestCase):
    def setUp(self):
        self.ci = set(COMMANDER['color_identity'])
        self.profile = S.commander_profile(COMMANDER, KW)
        self.paths = S.build_pathways(self.profile, POOL, self.ci)
        self.by_id = {p['id']: p for p in self.paths}

    def test_pathways_discovered(self):
        self.assertEqual(set(self.by_id), {'cast-grant:cascade', 'copy-amplified:cascade'})

    def test_suppliers_must_cost_three_or_more(self):
        names = set(self.by_id['cast-grant:cascade']['names']['suppliers'])
        self.assertIn('Spell B', names)
        self.assertNotIn('Spell A', names)
        self.assertNotIn('Filler Instant 0', names)  # mana value 1

    def test_identity_legality_attraction_and_prepare_filter_the_pool(self):
        allnames = set()
        for p in self.paths:
            for v in p['names'].values():
                allnames.update(v)
        for bad in ('Red Spell', 'Banned Spell', 'Fixture Ticket', 'Prepared Trio', 'Adventure Card', 'Source Copier'):
            self.assertNotIn(bad, allnames)

    def test_no_grant_means_no_pathway(self):
        plain = card('Plain Beast', 'Creature — Beast', 'Trample', keywords=['Trample'])
        self.assertEqual(S.build_pathways(S.commander_profile(plain, KW), POOL, {'G'}), [])

    def test_storm_not_discovered(self):
        self.assertFalse(any(p['mechanic'] == 'storm' for p in self.paths))

    def test_only_triggered_copiers_are_amplifiers(self):
        amp = self.by_id['copy-amplified:cascade']['names']['amplifiers']
        self.assertEqual(amp, ['Copy Ability'])  # not the activated-ability copier, not the opponent's copier

    def test_amplifier_link_cites_707_10(self):
        link = [l for l in self.by_id['copy-amplified:cascade']['links'] if l['role'] == 'ability-copy-amplifier'][0]
        self.assertEqual(link['rule'], '707.10')
        self.assertIn('704.5j', link['caveat'])

    def test_amplified_needs_an_owned_amplifier_to_meet_coverage(self):
        amp = self.by_id['copy-amplified:cascade']
        amp['owned'] = {'suppliers': 20, 'payoffs': 0, 'cheap_hits': 20, 'amplifiers': 0}
        self.assertEqual(S.coverage(amp, 'owned')['status'], 'not-met')

    def test_coverage_statuses(self):
        rich = {'id': 'cast-grant:cascade', 'counts': {'suppliers': 20, 'cheap_hits': 12}}
        self.assertEqual(S.coverage(rich)['status'], 'meets-heuristic-thresholds')
        some = {'id': 'cast-grant:cascade', 'counts': {'suppliers': 3, 'cheap_hits': 0}}
        self.assertEqual(S.coverage(some)['status'], 'partial')
        none = {'id': 'cast-grant:cascade', 'counts': {'suppliers': 0, 'cheap_hits': 0}}
        self.assertEqual(S.coverage(none)['status'], 'not-met')


class DeckTests(unittest.TestCase):
    def setUp(self):
        # A pool big enough for a 63-spell draft: plain in-identity creatures of varied mana value.
        self.pool = POOL + [card(f'Filler Creature {i}', 'Creature — Beast', cmc=1 + i % 5, mana_cost='{2}{G}') for i in range(60)]
        self.ci = set(COMMANDER['color_identity'])
        self.profile = S.commander_profile(COMMANDER, KW)
        self.paths = {p['id']: p for p in S.build_pathways(self.profile, self.pool, self.ci)}

    def test_draft_is_singleton_legal_in_identity_and_excludes_commander_and_attractions(self):
        deck = S.build_deck(self.paths['cast-grant:cascade'], self.pool, self.ci, COMMANDER['name'])
        names = [c['name'] for c in deck['spells']]
        self.assertEqual(len(names), len(set(names)))
        for bad in ('Test Proof', 'Red Spell', 'Banned Spell', 'Fixture Ticket', 'Forest'):
            self.assertNotIn(bad, names)

    def test_total_with_commander_is_exactly_100(self):
        deck = S.build_deck(self.paths['cast-grant:cascade'], self.pool, self.ci, COMMANDER['name'])
        self.assertEqual(deck['spell_count'], 63)
        self.assertEqual(deck['land_count'], 36)
        self.assertEqual(deck['total_with_commander'], 100)

    def test_copy_amplified_draft_contains_the_amplifier(self):
        deck = S.build_deck(self.paths['copy-amplified:cascade'], self.pool, self.ci, COMMANDER['name'])
        self.assertGreaterEqual(deck['amplifiers_in_draft'], 1)
        self.assertIn('Copy Ability', [c['name'] for c in deck['spells']])

    def test_amplified_draft_differs_from_base_draft(self):
        base = S.build_deck(self.paths['cast-grant:cascade'], self.pool, self.ci, COMMANDER['name'])
        amp = S.build_deck(self.paths['copy-amplified:cascade'], self.pool, self.ci, COMMANDER['name'])
        self.assertNotEqual([c['name'] for c in base['spells']], [c['name'] for c in amp['spells']])

    def test_owned_overlay_restricts_spells_and_nonbasic_lands(self):
        owned = {'spell-b', 'cascade-bear', 'filler-instant-1', 'teal-shore'}
        deck = S.build_deck(self.paths['cast-grant:cascade'], self.pool, self.ci, COMMANDER['name'], owned=owned)
        names = {c['name'] for c in deck['spells']}
        self.assertTrue(names <= {'Spell B', 'Cascade Bear', 'Filler Instant 1'})
        self.assertIn({'name': 'Teal Shore', 'count': 1, 'kind': 'nonbasic'}['name'], [l['name'] for l in deck['lands']])
        self.assertGreater(deck['shortfall'], 0)

    def test_unowned_nonbasic_not_used(self):
        deck = S.build_deck(self.paths['cast-grant:cascade'], self.pool, self.ci, COMMANDER['name'], owned={'spell-b'})
        self.assertNotIn('Teal Shore', [l['name'] for l in deck['lands']])


class NegativeControlTests(unittest.TestCase):
    def test_class_cards_are_legal_deck_cards(self):
        self.assertTrue(S.is_playable_card(card('Gossip Class', 'Enchantment — Class', layout='class')))

    def test_attraction_is_not_a_deck_card(self):
        self.assertFalse(S.is_playable_card(card('Ticket', 'Artifact — Attraction', layout='attraction')))

    def test_source_restricted_copier_is_not_an_amplifier(self):
        self.assertFalse(S.is_triggered_copier(card('Source Copier', 'Creature — Shade',
                         'Whenever you cast a spell, copy target triggered ability from a creature source.')))

    def test_adventure_and_prepare_are_not_cascade_suppliers(self):
        commander = card('Adv Lord', 'Legendary Creature — Elf', 'Instant and sorcery spells you cast from your hand have cascade.',
                         cmc=5, keywords=['Cascade'])
        pool = [commander, card('Adventure Card', 'Creature — Halfling // Sorcery — Adventure', cmc=3, layout='adventure'),
                card('Prepared Trio', 'Creature — Bard // Sorcery', cmc=3, layout='prepare'),
                card('Plain Sorcery', 'Sorcery', cmc=3)]
        p = S.build_pathways(S.commander_profile(commander, KW), pool, {'G', 'U'})[0]
        self.assertEqual(p['names']['suppliers'], ['Plain Sorcery'])

    def test_non_cascade_grant_has_no_cascade_assumptions(self):
        lord = card('Flying Lord', 'Legendary Creature — Angel', 'Creature spells you cast have flying.', cmc=5, keywords=['Flying'])
        pool = [lord, card('Bear', 'Creature — Bear', cmc=1), card('Copier', 'Creature — X',
                'Whenever you cast a spell, copy target triggered ability you control.', cmc=3)]
        paths = S.build_pathways(S.commander_profile(lord, KW), pool, {'G', 'U'})
        self.assertEqual([p['id'] for p in paths], ['cast-grant:flying'])
        self.assertNotIn('cheap_hits', paths[0]['counts'])
        self.assertNotIn('amplifiers', paths[0]['counts'])

    def test_conditional_cast_trigger_is_not_parsed(self):
        c = card('If Mage', 'Creature — Wizard', 'Whenever you cast an instant or sorcery spell if you control a Forest, draw a card.')
        self.assertEqual(S.commander_profile(c, KW)['triggers'], [])

    def test_coverage_is_labelled_heuristic(self):
        cov = S.coverage({'id': 'cast-grant:cascade', 'counts': {'suppliers': 20, 'cheap_hits': 12}})
        self.assertIn('not validated', cov['note'])


if __name__ == '__main__':
    unittest.main()
