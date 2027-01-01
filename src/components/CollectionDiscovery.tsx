import { useMemo, useState } from 'react';
import type { CollectionState } from '../models/collection';
import { CONCEPT_TEXT, type Concept, type ConceptKind, type Evidence } from '../experimental/collection/collectionDiscovery';
import { collectionDiscoveryInput, collectionDiscoveryReport, DISCOVERY_UI_CAPS, filterConcepts } from '../experimental/collection/collectionInput';
import { threeCardChains, type ChainTheme } from '../experimental/collection/chainDiscovery';
import { CollectionChains } from './CollectionChains';
import { CollectionRepair } from './CollectionRepair';
import { BuildAround } from './BuildAround';

const COLORS = ['W', 'U', 'B', 'R', 'G'] as const;
const COLOR_NAME: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
const EVIDENCE_LABEL: Record<Evidence, string> = {
  'text-matched': 'Card text suggests this · not tested',
  'engine-verified': 'Tested in the game engine',
  'engine-verified-with-limitations': 'Tested in the game engine · some limits',
};

/**
 * Collection-wide discovery. Separate from deck upgrades: nothing shown here is a legal change to a saved deck.
 * Read-only: no collection, allocation, storage or scoring writes.
 */
export function CollectionDiscovery({ state }: { state: CollectionState }) {
  const report = useMemo(() => collectionDiscoveryReport(state), [state]);
  const excluded = useMemo(() => collectionDiscoveryInput(state).excluded, [state]);
  const [colors, setColors] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<ConceptKind | ''>('');
  const [evidence, setEvidence] = useState<Evidence | ''>('');
  const [cardName, setCardName] = useState('');
  const [selected, setSelected] = useState<string>('');
  const [size, setSize] = useState<'all' | 'two' | 'three'>('all');
  const [chainTheme, setChainTheme] = useState<ChainTheme | ''>('');
  const chains = useMemo(() => threeCardChains(state), [state]);

  const cardNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of report.concepts) for (const p of c.participants) names.add(p.name);
    return [...names].sort((a, b) => a.localeCompare(b, 'en'));
  }, [report]);

  const shown = useMemo(() => filterConcepts(report.concepts, { colors, kind, evidence, cardName }), [report, colors, kind, evidence, cardName]);
  const toggleColor = (c: string) => setColors((prev) => {
    const next = new Set(prev);
    if (next.has(c)) next.delete(c);
    else next.add(c);
    return next;
  });

  return (
    <section aria-label="Collection discovery" className="collection-discovery">
      <h3>Collection discovery · experimental</h3>
      <p className="meta-text">
        Searches your whole collection for mechanical interactions. These are leads for new decks, not legal upgrades to any saved deck.
        Counts are provisional, and no result changes scores, allocations or saved data.
      </p>
      <p className="meta-text" data-testid="coverage">
        Searched {report.eligibleCards} owned commander-legal cards; {report.classifiedCards} have a recognised role. Up to {DISCOVERY_UI_CAPS.perKind} discoveries are listed per theme.
        Not shown yet: {report.disabledKinds.map((k) => CONCEPT_TEXT[k]).join('; ')}.
      </p>

      {excluded.length > 0 && (
        <p className="meta-text" data-testid="excluded">
          Not checked: {excluded.length} owned {excluded.length === 1 ? 'record is' : 'records are'} missing data needed for a safe check ({excluded.map((e) => `${e.name}: ${e.reason}`).join('; ')}). Your copies are unchanged.
        </p>
      )}
      <fieldset>
        <legend>Colours you can play</legend>
        {COLORS.map((c) => (
          <label key={c} style={{ marginRight: '0.75rem' }}>
            <input type="checkbox" checked={colors.has(c)} onChange={() => toggleColor(c)} aria-label={`Show colours that fit ${COLOR_NAME[c]}`} style={{ width: 'auto', margin: '0 0.35rem 0 0' }} />
            {COLOR_NAME[c]}
          </label>
        ))}
        <p className="meta-text">Tick the colours you can play. A discovery shows when every colour it needs is ticked. Colourless discoveries always show.</p>
      </fieldset>

      <label>Mechanical theme
        <select aria-label="Mechanical theme" value={kind} onChange={(e) => setKind(e.target.value as ConceptKind | '')}>
          <option value="">All themes</option>
          {Object.entries(CONCEPT_TEXT).filter(([k]) => !report.disabledKinds.includes(k as ConceptKind)).map(([k, text]) => (
            <option key={k} value={k}>{text}</option>
          ))}
        </select>
      </label>{' '}
      <label>Evidence
        <select aria-label="Evidence" value={evidence} onChange={(e) => setEvidence(e.target.value as Evidence | '')}>
          <option value="">Any evidence</option>
          {(Object.keys(EVIDENCE_LABEL) as Evidence[]).map((e) => (
            <option key={e} value={e}>{EVIDENCE_LABEL[e]} ({report.concepts.filter((c) => c.evidence === e).length})</option>
          ))}
        </select>
      </label>{' '}
      <label>Card
        <select aria-label="Card" value={cardName} onChange={(e) => setCardName(e.target.value)}>
          <option value="">Any card</option>
          {cardNames.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>

      <label>Interaction size
        <select aria-label="Interaction size" value={size} onChange={(e) => setSize(e.target.value as 'all' | 'two' | 'three')}>
          <option value="all">Two-card and three-card</option>
          <option value="two">Two-card only</option>
          <option value="three">Three-card chains only</option>
        </select>
      </label>{' '}
      <label>Chain theme
        <select aria-label="Chain theme" value={chainTheme} onChange={(e) => setChainTheme(e.target.value as ChainTheme | '')}>
          <option value="">All chain themes</option>
          <option value="sacrifice">Sacrifice and death triggers</option>
          <option value="tokens">Token mana</option>
        </select>
      </label>

      {size !== 'three' && (
        <>
          <p role="status">{shown.length} of {report.concepts.length} discoveries shown</p>
          {shown.length === 0 && <p className="meta-text">No discovery matches these filters. Clear a filter to see more.</p>}
          <ul className="collection-discovery-list" style={{ listStyle: 'none', padding: 0 }}>
            {shown.map((c) => (
              <ConceptRow key={c.id} concept={c} open={selected === c.id} onToggle={() => setSelected(selected === c.id ? '' : c.id)} />
            ))}
          </ul>
        </>
      )}
      {size !== 'two' && <CollectionChains report={chains} cardName={cardName} theme={chainTheme} />}
      <BuildAround state={state} />
      <CollectionRepair state={state} />
    </section>
  );
}

function ConceptRow({ concept: c, open, onToggle }: { concept: Concept; open: boolean; onToggle: () => void }) {
  const [a, b] = c.participants;
  const colours = c.requiredColors.length ? c.requiredColors.map((x) => COLOR_NAME[x] ?? x).join(' + ') : 'Colourless';
  return (
    <li style={{ borderTop: '1px solid var(--border, #ddd)', padding: '0.5rem 0' }}>
      <button className="management-button" aria-expanded={open} onClick={onToggle} style={{ textAlign: 'left', width: '100%', overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
        <strong>{a.name}</strong> + <strong>{b.name}</strong>
        <span className="meta-text"> · {colours} · {c.availableNow ? 'you have copies not in a deck' : 'some copies are in a deck'} · {EVIDENCE_LABEL[c.evidence]}</span>
      </button>
      {open && (
        <div style={{ paddingLeft: '0.75rem', marginTop: '0.5rem' }}>
          <p>{c.text}.</p>
          <p><strong>Cards involved</strong></p>
          <ul>
            {c.participants.map((p) => (
              <li key={p.scryfallId}>
                {p.name} <span className="meta-text">({p.role === 'producer' ? 'provides' : 'uses'}; {p.ownedUnassigned} of your {p.ownedTotal} copies not in a deck)</span>
                {c.alreadyInDeck.includes(p.name) && <span className="meta-text"> · already in a saved deck</span>}
              </li>
            ))}
          </ul>
          <p><strong>How it works</strong>: {a.role === 'producer' ? a.name : b.name} creates or enables the effect, and {a.role === 'consumer' ? a.name : b.name} responds to it.</p>
          <p><strong>Commanders you own that fit</strong>: {c.potentialCommanders.length ? `${c.potentialCommanders.slice(0, 8).map((x) => x.name).join(', ')}${c.potentialCommanders.length > 8 ? ` and ${c.potentialCommanders.length - 8} more` : ''}` : 'none owned with this colour identity'}</p>
          <p><strong>Evidence</strong>: {EVIDENCE_LABEL[c.evidence]}. {c.limitation}</p>
        </div>
      )}
    </li>
  );
}
