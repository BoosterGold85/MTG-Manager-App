import { useMemo, useState } from 'react';
import type { CollectionState } from '../models/collection';
import { collectionDiscoveryInput } from '../experimental/collection/collectionInput';
import { discoverCollectionReport, CONCEPT_TEXT } from '../experimental/collection/collectionDiscovery';
import { buildAround, BUILD_EVIDENCE_TEXT, SKELETON_TARGET, type BuildAroundPlan, type Seed } from '../experimental/collection/buildAround';

const CATEGORY_TEXT: Record<string, string> = {
  engine: 'Engine pieces',
  ramp: 'Ramp',
  draw: 'Card draw',
  interaction: 'Interaction',
  payoff: 'Payoff',
};
const COMPLEMENT_SHOWN = 12;

/**
 * Build Around: choose an owned card, owned commander or discovered engine and explore what could be built around it.
 * Experimental and read-only. It proposes; it never allocates copies, edits a deck or saves anything.
 */
export function BuildAround({ state }: { state: CollectionState }) {
  const options = useMemo(() => {
    const { cards } = collectionDiscoveryInput(state);
    const report = discoverCollectionReport(cards, { perKind: 100000, perCard: 100000 });
    const eligible = cards.filter((c) => c.commanderLegal && c.ownedTotal > 0).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    const engines = report.concepts.map((c) => ({ id: c.id, label: `${CONCEPT_TEXT[c.kind]}: ${c.participants[0].name} + ${c.participants[1].name}` }));
    return { eligible, engines };
  }, [state]);
  const [choice, setChoice] = useState<string>('');
  const [commanderId, setCommanderId] = useState<string>('');
  const [showAll, setShowAll] = useState(false);

  const seed: Seed | null = useMemo(() => {
    if (!choice) return null;
    const [kind, id] = choice.split(':', 2) as [Seed['kind'], string];
    return { kind, id };
  }, [choice]);
  const plan: BuildAroundPlan | null = useMemo(() => (seed ? buildAround(state, seed, { commanderOracleId: commanderId || undefined }) : null), [state, seed, commanderId]);

  return (
    <section aria-label="Build around a card" className="build-around">
      <h4>Build around a card · experimental</h4>
      <p className="meta-text">
        Pick a card you own, a commander you own, or a discovered engine. You get a creative strategic identity, commanders you own that fit, complementary cards, a preliminary skeleton and the evidence for each link.
        Nothing here allocates copies or changes a deck.
      </p>
      <label>Start from
        <select aria-label="Start from" value={choice} onChange={(e) => { setChoice(e.target.value); setCommanderId(''); setShowAll(false); }}>
          <option value="">Choose a starting point</option>
          <optgroup label="Owned cards">
            {options.eligible.map((c) => <option key={`card:${c.oracleId}`} value={`card:${c.oracleId}`}>{c.name}</option>)}
          </optgroup>
          <optgroup label="Discovered engines">
            {options.engines.slice(0, 200).map((e) => <option key={`engine:${e.id}`} value={`engine:${e.id}`}>{e.label}</option>)}
          </optgroup>
        </select>
      </label>

      {plan && (
        <div data-testid="build-around-result" style={{ marginTop: '0.5rem' }}>
          <p><strong>{plan.identity}</strong></p>

          <p><strong>Commanders you own that fit</strong>{plan.commanders.length === 0 ? ': none owned with this colour identity.' : ''}</p>
          {plan.commanders.length > 0 && (
            <label>Commander
              <select aria-label="Commander" value={plan.chosenCommander?.oracleId ?? ''} onChange={(e) => { setCommanderId(e.target.value); setShowAll(false); }}>
                {plan.commanders.slice(0, 60).map((c) => <option key={c.oracleId} value={c.oracleId}>{c.name} · covers {c.fits} {c.fits === 1 ? 'link' : 'links'}</option>)}
              </select>
            </label>
          )}

          <p><strong>Complementary cards</strong> <span className="meta-text">· {plan.complements.length} linked {plan.complements.length === 1 ? 'card' : 'cards'} in your collection{plan.chosenCommander ? ` that fit ${plan.chosenCommander.name}` : ''}</span></p>
          {plan.complements.length === 0 && <p className="meta-text">No verified link in your collection. Explore the commander's own text, or try another starting point.</p>}
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {(showAll ? plan.complements : plan.complements.slice(0, COMPLEMENT_SHOWN)).map((x) => (
              <li key={x.oracleId} style={{ padding: '0.25rem 0', borderTop: '1px solid var(--border, #ddd)' }}>
                <strong>{x.name}</strong> <span className="meta-text">· {x.relation === 'direct' ? 'direct' : 'indirect'} · {x.ownedUnassigned} of your copies not in a deck · {BUILD_EVIDENCE_TEXT[x.evidence]}</span>
                <div className="meta-text">{x.relationText}</div>
                <div className="meta-text">Limits: {x.limitation}</div>
              </li>
            ))}
          </ul>
          {!showAll && plan.complements.length > COMPLEMENT_SHOWN && (
            <button className="management-button" onClick={() => setShowAll(true)}>Show the other {plan.complements.length - COMPLEMENT_SHOWN} linked cards</button>
          )}

          <p><strong>Preliminary skeleton</strong> <span className="meta-text">· {plan.skeleton.length} of {SKELETON_TARGET} slots from owned cards · not a legal or tested deck</span></p>
          {(['engine', 'ramp', 'draw', 'interaction', 'payoff'] as const).map((cat) => {
            const slots = plan.skeleton.filter((s) => s.category === cat);
            if (slots.length === 0) return null;
            return (
              <div key={cat}>
                <strong>{CATEGORY_TEXT[cat]}</strong>
                <span className="meta-text"> · {slots.map((s) => `${s.name} (${s.ownedUnassigned} not in a deck)`).join('; ')}</span>
              </div>
            );
          })}

          <p><strong>Win conditions</strong> <span className="meta-text">· from card text, not simulated</span></p>
          <ul>{plan.winConditions.length ? plan.winConditions.slice(0, 8).map((w) => <li key={w.name}>{w.name}: {w.text}</li>) : <li className="meta-text">None found in the owned text.</li>}</ul>

          {plan.alternatives.length > 0 && (
            <>
              <p><strong>Alternative strategies</strong></p>
              <ul>{plan.alternatives.map((a) => <li key={`${a.identity}|${a.partner}`}>{a.identity}, with {a.partner}</li>)}</ul>
            </>
          )}

          <p><strong>Limitations</strong></p>
          <ul>{plan.limitations.map((l) => <li key={l} className="meta-text">{l}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
