import { useMemo, useState } from 'react';
import type { CollectionState } from '../models/collection';
import { collectionDiscoveryInput } from '../experimental/collection/collectionInput';
import { repairCardMetadata, type RepairRequest } from '../experimental/collection/metadataRepair';
import { collectionRepository } from '../storage/collectionRepository';

type Preview = { scryfallId: string; name: string; before: string; after: string; quantities: string; next: CollectionState };

/**
 * Metadata-only repair for owned cards whose saved record lacks an Oracle ID. Preview first; nothing is saved until
 * the owner confirms. Quantities, binders and deck allocations are checked to be unchanged before saving.
 */
export function CollectionRepair({ state }: { state: CollectionState }) {
  const missing = useMemo(() => collectionDiscoveryInput(state).excluded.filter((e) => e.reason === 'missing Oracle ID'), [state]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  if (missing.length === 0) return null;

  async function previewRepair(scryfallId: string, name: string) {
    setBusy(true);
    setStatus('Fetching the exact printing from Scryfall…');
    try {
      const item = state.items.find((i) => i.scryfallId === scryfallId);
      if (!item) throw new Error('This card is no longer in the collection.');
      const response = await fetch(`https://api.scryfall.com/cards/${encodeURIComponent(scryfallId)}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`Scryfall did not return the card (HTTP ${response.status}). Nothing was changed.`);
      const fresh = (await response.json()) as RepairRequest['fresh'];
      const request: RepairRequest = {
        scryfallId,
        expectedSet: item.setCode.toLowerCase(),
        expectedCollectorNumber: item.collectorNumber,
        fresh,
        expectedRevision: state.revision,
        checkedAt: new Date().toISOString(),
      };
      const next = repairCardMetadata(state, request);
      const before = state.metadata[scryfallId];
      const after = next.metadata[scryfallId];
      const sum = (s: CollectionState) => s.items.filter((i) => i.scryfallId === scryfallId).reduce((n, i) => [n[0] + i.quantityOwned, n[1] + i.quantityAssigned, n[2] + i.quantityUnassigned], [0, 0, 0]);
      const qb = sum(state);
      const qa = sum(next);
      setPreview({
        scryfallId,
        name,
        before: `Oracle ID ${before?.oracleId ?? 'missing'}; commander ${before?.legalities?.commander ?? 'unknown'}`,
        after: `Oracle ID ${after.oracleId ?? 'missing'}; commander ${after.legalities?.commander ?? 'unknown'}; colour identity ${(after.colorIdentity ?? []).join('') || 'colourless'}`,
        quantities: `owned ${qa[0]}, in decks ${qa[1]}, not in decks ${qa[2]} (before: ${qb[0]}, ${qb[1]}, ${qb[2]})`,
        next,
      });
      setStatus('Review the change, then confirm. Nothing is saved yet.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not prepare the repair. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!preview) return;
    setBusy(true);
    try {
      // The atomic, revision-checked save rejects the write if the collection changed since the preview.
      await collectionRepository.save(preview.next, state.revision);
      setStatus(`Saved as revision ${preview.next.revision}. Reload the page to see the refreshed discovery panel.`);
      setPreview(null);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save. Nothing was changed. Reload and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Metadata repair" className="collection-repair">
      <h4>Repair saved card data</h4>
      <p className="meta-text">
        These owned cards have a saved record without an Oracle ID, so they are not checked. Repair updates only the card record from Scryfall for the exact printing you own.
        Your quantities, binders and deck allocations are not changed.
      </p>
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {missing.map((m) => (
          <li key={m.scryfallId} style={{ padding: '0.25rem 0' }}>
            <span>{m.name}</span>{' '}
            <button className="management-button" disabled={busy} onClick={() => previewRepair(m.scryfallId, m.name)}>Preview repair for {m.name}</button>
          </li>
        ))}
      </ul>
      {preview && (
        <div role="dialog" aria-label={`Repair preview for ${preview.name}`} style={{ border: '1px solid var(--border, #ddd)', padding: '0.5rem', marginTop: '0.5rem' }}>
          <p><strong>{preview.name}</strong></p>
          <p className="meta-text">Before: {preview.before}</p>
          <p className="meta-text">After: {preview.after}</p>
          <p className="meta-text">Quantities: {preview.quantities}</p>
          <button className="management-button" disabled={busy} onClick={confirm}>Confirm and save repair</button>{' '}
          <button className="management-button" disabled={busy} onClick={() => setPreview(null)}>Cancel</button>
        </div>
      )}
      {status && <p role="status" className="meta-text">{status}</p>}
    </section>
  );
}
