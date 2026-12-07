import { useEffect, useMemo, useRef, useState } from 'react';
import type { CardMetadata, CollectionState } from '../models/collection';
import type { Deck } from '../models/deck';
import { formatOf } from '../decks/formats';
import { fingerprint } from '../experimental/universal/compiler';
import { ANALYZER_VERSION } from '../experimental/universal/protocol';
import type { DiscoveryResult } from '../experimental/universal/discovery';
import { DiscoveryClient } from '../experimental/universal/discoveryClient';
import { discoveryInput } from '../experimental/universal/discoveryInput';
import { copyAvailability } from '../experimental/universal/missingCopies';
import type { CopyAvailability } from '../experimental/universal/missingCopies';
import { Finding, Limits } from './BrewLabDiscovery';

type Run = { card: CardMetadata; result?: DiscoveryResult; error?: string; running: boolean };

/** Prototype, Brew Lab build only. Read-only: asks the discovery worker what an owned card that is not in the
 * deck would open up beside the saved deck. Writes nothing, changes no score or ranking, proposes no cut or swap. */
export function WhatYouMightBeMissing({ state, deck }: { state: CollectionState; deck: Deck }) {
  const input = useMemo(() => discoveryInput(state, deck), [state, deck]);
  const [focusId, setFocusId] = useState('');
  const [run, setRun] = useState<Run | null>(null);
  const client = useRef<DiscoveryClient | null>(null), serial = useRef(0);
  useEffect(() => () => { ++serial.current; client.current?.cancel(); }, []);
  const card = input.candidates.find(c => c.scryfallId === focusId);
  const intent = deck.intelligenceIntent;

  const start = async () => {
    if (!card) return;
    const token = ++serial.current; client.current?.cancel(); client.current ||= new DiscoveryClient();
    setRun({ card, running: true });
    try {
      const result = await client.current.run({
        revision: fingerprint([ANALYZER_VERSION, deck.id, input.revision, card.scryfallId, 'missing']),
        cards: [...input.deckCards, card], focusId: card.scryfallId, anchorIds: input.anchorIds, partnerIds: input.partnerIds, library: 40,
      });
      if (token !== serial.current) return;
      setRun({ card, result, running: false });
    } catch (error) {
      if (token !== serial.current || error instanceof DOMException && error.name === 'AbortError') return;
      setRun({ card, error: error instanceof Error ? error.message : 'Discovery failed.', running: false });
    }
  };
  const cancel = () => { ++serial.current; client.current?.cancel(); setRun(r => r && { ...r, running: false, error: 'Discovery cancelled. Saved data is unchanged.' }); };

  return <section className="overview-block" aria-label="What you might be missing">
    <h2>What you might be missing</h2>
    <p className="meta-text">Prototype · engine-witnessed evidence in hypothetical scenarios, independent review pending. Not a score, a ranking, a swap or a claim about real games.</p>
    {intent && <p className="meta-text" aria-label="Saved deck intent">Saved plan: “{intent.plan}” · {intent.target === 'competitive' ? 'Competitive' : 'Casual'}</p>}
    {!input.candidates.length
      ? <p>No owned cards outside this deck are eligible to check{input.outsideIdentity ? ` · ${input.outsideIdentity} left out for being outside your commander's color identity` : ''}.</p>
      : <>
        <label>Owned card to check<select aria-label="Focus card" value={focusId} onChange={e => { setFocusId(e.target.value); setRun(null); }}>
          <option value="">Choose an owned card</option>
          {input.candidates.map(c => <option key={c.scryfallId} value={c.scryfallId}>{c.name}</option>)}
        </select></label>
        <button className="management-button" disabled={!card || run?.running} onClick={() => void start()}>{card ? `Find what ${card.name} opens up` : 'Find what it opens up'}</button>
        {run?.running && <><p role="status">Testing in an isolated worker…</p><button className="management-button" onClick={cancel}>Cancel discovery</button></>}
      </>}
    {run && !run.running && run.error && <p role="alert">{run.error}</p>}
    {run?.result && !run.running && <Outcome state={state} deck={deck} run={run} result={run.result} />}
  </section>;
}

function Outcome({ state, deck, run, result }: { state: CollectionState; deck: Deck; run: Run; result: DiscoveryResult }) {
  const availability = copyAvailability(state, run.card, deck);
  return <div aria-label={`Findings for ${run.card.name}`}>
    <h3>{run.card.name}</h3>
    <p className="meta-text" aria-label="Copy availability">{availabilityText(availability, formatOf(deck))}</p>
    {result.findings.length
      ? <>
        <p><strong>{result.findings.length} engine-witnessed {result.findings.length === 1 ? 'chain' : 'chains'}</strong> · provisional, not independently reviewed.</p>
        {result.findings.map((finding, i) => <div key={i} aria-label="Engine-witnessed finding"><p className="meta-text">Engine-witnessed · hypothetical scenario · pending independent review</p><Finding name={run.card.name} finding={finding} /></div>)}
      </>
      : <p>No chain was witnessed for {run.card.name} in this bounded pass. This does not establish that it lacks synergy here.</p>}
    <Limits result={result} />
    {(result.interpretation.unsupported.length > 0 || result.interpretation.deferred.length > 0) && <details>
      <summary>Unknown mechanics in this check ({result.interpretation.unsupported.length + result.interpretation.deferred.length})</summary>
      <p>Unknown means the engine could not read this text, so effects through it are unresolved, not absent.</p>
      <ul>{[...result.interpretation.unsupported, ...result.interpretation.deferred].map((line, i) => <li key={i}>{line}</li>)}</ul>
    </details>}
  </div>;
}

function availabilityText(a: CopyAvailability, format: string): string {
  const legal = `Legality in ${format}: ${a.legality}.`;
  if (a.status === 'available') return `Unallocated copy available: ${a.unallocated} of ${a.owned} owned, not assigned to a deck. ${legal}`;
  if (a.status === 'none-unallocated') return `No unallocated copy: all ${a.owned} owned ${a.owned === 1 ? 'copy is' : 'copies are'} assigned to decks. ${legal}`;
  return `Copy availability unknown: no collection ledger record for this card. ${legal}`;
}
