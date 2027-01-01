#!/usr/bin/env python3
"""Build the universal mechanical registry from public sources.

Inputs (downloaded by the caller, paths given as arguments; nothing personal is read):
  --cr        Magic Comprehensive Rules plain-text file
  --oracle    Scryfall oracle-cards bulk (JSON Lines, uncompressed)
  --mtgjson   MTGJSON Keywords.json
  --sf-cat    directory holding Scryfall catalog JSON files (keyword-abilities, keyword-actions, ability-words)
  --out       output registry JSON
  --templates optional output path for unnamed Oracle text templates

Output is deterministic for fixed inputs. Every entry records its source and verification status.
"""
import argparse, collections, hashlib, json, os, re, sys

def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()

def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')

def parse_cr(path):
    lines = open(path, encoding='utf-8-sig').read().splitlines()
    # Chapter headings: "601. Casting Spells" (no sub-number), one per chapter.
    chapters = []
    for i, l in enumerate(lines):
        m = re.match(r'^(\d{3})\. ([A-Z][^\n]{2,60})$', l)
        if m:
            chapters.append({'number': m.group(1), 'title': m.group(2).strip()})
    # Keyword abilities (702.N) and keyword actions (701.N): first line of each rule is the name.
    rules = {}
    for l in lines:
        m = re.match(r'^(70[12])\.(\d+)\. (\S[^.(]{0,60}?)\.?\s*(\(.*)?$', l)
        if m:
            rules.setdefault(m.group(1), {})[int(m.group(2))] = (m.group(3).strip(), (m.group(4) or '').strip())
    # Ability words: rule 207.2c lists them in one sentence.
    aw_sentence = next((l for l in lines if l.startswith('207.2c')), '')
    m = re.search(r'The ability words are (.*?)\.$', aw_sentence)
    ability_words = []
    if m:
        raw = m.group(1).replace(', and ', ', ').replace(' and ', ', ')
        ability_words = [w.strip() for w in raw.split(',') if w.strip()]
    return lines, chapters, rules, ability_words

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cr', required=True)
    ap.add_argument('--oracle', required=True)
    ap.add_argument('--mtgjson', required=True)
    ap.add_argument('--sf-cat', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--templates')
    ap.add_argument('--cr-effective', default='')
    a = ap.parse_args()

    lines, chapters, rules, cr_ability_words = parse_cr(a.cr)
    cr_kw = {n: v for n, v in rules.get('702', {}).items() if n != 1}  # 702.1 is introductory text
    cr_act = {n: v for n, v in rules.get('701', {}).items() if n != 1}  # 701.1 is introductory text

    mt = json.load(open(a.mtgjson))['data']
    sf = {n: json.load(open(os.path.join(a.sf_cat, f'cat-{n}.json')))['data']
          for n in ['keyword-abilities', 'keyword-actions', 'ability-words']}

    cards = [json.loads(l) for l in open(a.oracle, encoding='utf-8')]
    by_kw = collections.defaultdict(lambda: {'cards': 0, 'paper': 0, 'digital_only': 0, 'commander_legal': 0,
                                            'first': None, 'last': None})
    for c in cards:
        faces = [c] + c.get('card_faces', []) if c.get('card_faces') else [c]
        names = set(c.get('keywords', []))
        for kwname in names:
            s = by_kw[kwname]
            s['cards'] += 1
            if 'paper' in c.get('games', []):
                s['paper'] += 1
            if c.get('digital'):
                s['digital_only'] += 1
            if c.get('legalities', {}).get('commander') == 'legal':
                s['commander_legal'] += 1
            r = c.get('released_at')
            if r:
                s['first'] = r if s['first'] is None or r < s['first'] else s['first']
                s['last'] = r if s['last'] is None or r > s['last'] else s['last']

    def availability(stats):
        if stats is None or stats['cards'] == 0:
            return 'no-oracle-card'
        if stats['paper'] == 0:
            return 'digital-only'
        if stats['commander_legal'] == 0:
            return 'paper-non-commander-legal'
        return 'paper-commander-legal'

    entries = {}
    def add(kind, label, source, cr_rules=None, cr_text=None, status=None):
        key = f'{kind}:{slug(label)}'
        e = entries.get(key)
        if e is None:
            e = entries[key] = {'id': key, 'label': label, 'kind': kind, 'sources': [], 'cr_rules': [],
                                'cr_text': None, 'verification': 'catalog-only', 'oracle_stats': None}
        if source not in e['sources']:
            e['sources'].append(source)
        for r in cr_rules or []:
            if r not in e['cr_rules']:
                e['cr_rules'].append(r)
        if cr_text and not e['cr_text']:
            e['cr_text'] = cr_text[:400]
        if 'formal-rule' in (status or ''):
            e['verification'] = 'formal-rule'
        return e

    for n, rule in sorted(cr_kw.items()):
        add('keyword-ability', rule[0], 'comprehensive-rules', [f'702.{n}'], rule[1], 'formal-rule')
    for n, rule in sorted(cr_act.items()):
        add('keyword-action', rule[0], 'comprehensive-rules', [f'701.{n}'], rule[1], 'formal-rule')
    for w in cr_ability_words:
        add('ability-word', w, 'comprehensive-rules:207.2c', ['207.2c'], None, 'formal-rule')
    cr_aw_lower = {w.lower() for w in cr_ability_words}
    for ch in chapters:
        add('rules-section', ch['title'], 'comprehensive-rules:section', [ch['number']], None, 'formal-rule')

    for name in sf['keyword-abilities']:
        add('keyword-ability', name, 'scryfall-catalog')
    for name in sf['keyword-actions']:
        add('keyword-action', name, 'scryfall-catalog')
    for name in sf['ability-words']:
        add('ability-word', name, 'scryfall-catalog')
    for name in mt.get('keywordAbilities', []):
        add('keyword-ability', name, 'mtgjson')
    for name in mt.get('keywordActions', []):
        add('keyword-action', name, 'mtgjson')
    for name in mt.get('abilityWords', []):
        add('ability-word', name, 'mtgjson')

    # Attach Oracle-side statistics to each registered keyword that Scryfall tags on cards.
    for e in entries.values():
        if e['kind'] in ('keyword-ability', 'keyword-action', 'ability-word'):
            st = by_kw.get(e['label'])
            if e['kind'] == 'keyword-ability':
                e['oracle_stats'] = dict(st) if st else None
                e['availability'] = availability(st)
            else:
                # Keyword actions and ability words are not tagged on cards; no card-tag availability is claimed.
                e['oracle_stats'] = None
                e['availability'] = 'untagged-rules-term'
    reg = sorted(entries.values(), key=lambda e: (e['kind'], e['label'].lower()))

    # Oracle keywords that no catalog lists (Scryfall tags them, rules and catalogs don't).
    known = {e['label'].lower() for e in reg}
    card_names = {c.get('name', '').lower() for c in cards}
    uncatalogued = sorted(k for k in by_kw if k.lower() not in known and k.lower() not in card_names)
    card_name_leaks = sum(1 for k in by_kw if k.lower() in card_names and k.lower() not in known)

    out = {
        'schema': 'universal-mechanical-registry/1',
        'sources': {
            'comprehensive_rules': {'effective': a.cr_effective, 'sha256': sha256(a.cr), 'bytes': os.path.getsize(a.cr)},
            'scryfall_oracle_cards': {'sha256': sha256(a.oracle), 'cards': len(cards)},
            'mtgjson_keywords': {'version': json.load(open(a.mtgjson))['meta'].get('version'), 'sha256': sha256(a.mtgjson)},
            'scryfall_catalogs': 'keyword-abilities, keyword-actions, ability-words (api.scryfall.com/catalog)',
        },
        'counts': {
            'entries': len(reg),
            'by_kind': dict(collections.Counter(e['kind'] for e in reg)),
            'by_verification': dict(collections.Counter(e['verification'] for e in reg)),
            'by_availability': dict(collections.Counter(e.get('availability', 'n/a') for e in reg)),
            'cr_keyword_abilities': len(cr_kw), 'cr_keyword_actions': len(cr_act),
            'cr_ability_words': len(cr_ability_words), 'cr_chapters': len(chapters),
            'oracle_keywords_uncatalogued': len(uncatalogued),
            'oracle_keyword_tags_equal_to_card_names': card_name_leaks,
        },
        'uncatalogued_oracle_keywords': uncatalogued,
        'entries': reg,
    }
    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps(out['counts'], indent=1))

    if a.templates:
        # Unnamed recurring Oracle text patterns: normalise card-specific text, count templates.
        names = {c['name'] for c in cards if c.get('name')}
        name_re = re.compile('|'.join(sorted((re.escape(n) for n in names if len(n) > 3), key=len, reverse=True)))
        tmpl = collections.Counter()
        examples = {}
        for c in cards:
            text = c.get('oracle_text') or ''
            for line in text.split('\n'):
                line = re.sub(r'\([^)]*\)', '', line).strip()
                if not line:
                    continue
                t = name_re.sub('CARDNAME', line)
                t = re.sub(r'\{[^}]+\}', '{X}', t)
                t = re.sub(r'\b\d+\b', 'N', t)
                t = re.sub(r'"[^"]*"', '"Q"', t)
                t = re.sub(r'\b(?:one|two|three|four|five|six|seven|eight|nine|ten|x)\b', 'N', t, flags=re.I)
                tmpl[t] += 1
                examples.setdefault(t, line[:160])
        top = [{'template': t, 'count': n, 'example': examples[t]} for t, n in tmpl.most_common(600)]
        with open(a.templates, 'w', encoding='utf-8') as f:
            json.dump({'schema': 'oracle-templates/1', 'distinct': len(tmpl), 'top': top}, f, ensure_ascii=False, indent=1)
        print('templates distinct', len(tmpl))

if __name__ == '__main__':
    sys.exit(main())
