import { useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { collectionRepository } from '../storage/collectionRepository';
import { collectionBackup, collectionStats } from '../storage/collectionManagement';
import { parseBackup, restoreBackup, restorePreview, MAX_BACKUP_BYTES } from '../storage/collectionRestore';
import type { ParsedBackup, RestorePreview } from '../storage/collectionRestore';
import type { CollectionState } from '../models/collection';

type Restore = { backup: ParsedBackup; preview: RestorePreview };

export function ManageCollection({ state, onClose, onClear, onRecalculate, tagging, tagStatus }: {
  onRecalculate?: () => void; tagging?: boolean; tagStatus?: string;
  state: CollectionState | null; onClose: () => void; onClear: () => void;
}) {
  const stats = collectionStats(state);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<Restore | null>(null);
  const [safeguardRevision, setSafeguardRevision] = useState<number | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [savedAcknowledged, setSavedAcknowledged] = useState(false);
  const [restored, setRestored] = useState<CollectionState | null>(null);
  const [status, setStatus] = useState('');
  // Single-flight guard: a second confirmation click cannot start another transaction.
  const replacing = useRef(false);

  // Downloads a complete backup and returns the revision it captured.
  async function downloadBackup(): Promise<number> {
    let url = '';
    try {
      const json = await collectionBackup(collectionRepository);
      url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `mtg-manager-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(anchor); anchor.click(); anchor.remove();
      return (JSON.parse(json) as { collection: CollectionState }).collection.revision;
    } finally { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }

  async function backup() {
    setBusy(true); setError('');
    try { await downloadBackup(); }
    catch { setError('Could not export your backup. Allow downloads and site storage, then try again.'); }
    finally { setBusy(false); }
  }

  async function chooseBackup(file: File | undefined) {
    if (!file) return;
    setError(''); setStatus(''); setRestore(null); setSafeguardRevision(null); setConfirmed(false); setSavedAcknowledged(false);
    if (file.size > MAX_BACKUP_BYTES) { setError('This backup is larger than 25 MB and cannot be restored. Nothing was changed.'); return; }
    setBusy(true);
    try {
      const backupFile = parseBackup(await file.text());
      // Preview against a fresh read so the expected revision is the one actually stored now.
      const current = await collectionRepository.load();
      setRestore({ backup: backupFile, preview: restorePreview(current, backupFile) });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'This backup could not be read. Nothing was changed.');
    } finally { setBusy(false); }
  }

  async function safeguard() {
    setBusy(true); setError('');
    try { setSafeguardRevision(await downloadBackup()); }
    catch { setError('Could not save the pre-restore backup, so nothing was restored. Allow downloads and try again.'); }
    finally { setBusy(false); }
  }

  async function replace() {
    if (!restore || replacing.current) return;
    replacing.current = true;
    setBusy(true); setError('');
    try {
      const next = await restoreBackup(collectionRepository, {
        backup: restore.backup, expectedRevision: restore.preview.currentRevision,
        safeguardRevision, confirmed,
      });
      setRestored(next);
      setRestore(null); setSafeguardRevision(null); setConfirmed(false); setSavedAcknowledged(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Restore failed. Nothing was changed. Reload and try again.');
    } finally { replacing.current = false; setBusy(false); }
  }

  const preview = restore?.preview;
  // Downloading is not proof of retention, so the user must also acknowledge saving the file.
  const canReplace = !!restore && safeguardRevision !== null && safeguardRevision === restore.preview.currentRevision && savedAcknowledged && confirmed && !busy;

  return <Dialog titleId="manage-title" onClose={onClose} className="management-dialog">
    <p className="eyebrow">YOUR LOCAL BINDER</p><h2 id="manage-title">Manage Collection</h2>
    <dl className="management-stats">
      <div><dt>Unique records</dt><dd>{stats.records.toLocaleString()}</dd></div>
      <div><dt>Physical cards</dt><dd>{stats.owned.toLocaleString()}</dd></div>
      <div><dt>Assigned</dt><dd>{stats.assigned.toLocaleString()}</dd></div>
      <div><dt>Unassigned</dt><dd>{stats.unassigned.toLocaleString()}</dd></div>
    </dl>
    <p><strong>Stored on this device</strong></p>
    <p>Collection data is currently stored locally in this browser. Keep your original ManaBox export as a backup.</p>
    {!state && <p>The sample binder is a demo, not your stored collection.</p>}
    <p>Last successful import: {state?.lastImport ? <><time dateTime={state.lastImport.importedAt}>{new Date(state.lastImport.importedAt).toLocaleString()}</time> · {state.lastImport.filename}</> : 'No successful import yet'}</p>
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    {restored && <section className="restore-complete" aria-labelledby="restore-done-title" role="status">
      <h3 id="restore-done-title">Backup restored</h3>
      <p>This device now holds {restored.items.length.toLocaleString()} collection records and {(restored.decks || []).length.toLocaleString()} decks from the backup.</p>
      <p>Your decks, ownership assignments, tag corrections and saved candidates were restored exactly as saved in the backup.</p>
      <button className="primary-button" onClick={() => window.location.reload()}>Show my restored binder</button>
    </section>}
    <button className="primary-button" disabled={busy} onClick={backup}>{busy ? 'Exporting…' : 'Export Backup'}</button>

    <section className="restore-control" aria-labelledby="restore-title">
      <h3 id="restore-title">Restore from backup</h3>
      <p>Restoring replaces everything saved on this device: collection, decks, ownership assignments, tag corrections and saved candidates.</p>
      <label className="restore-file">
        <span>Choose a backup file (.json)</span>
        <input type="file" accept=".json,application/json" aria-label="Backup file" disabled={busy}
          onChange={event => { void chooseBackup(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
      </label>
      {preview && restore && <div className="restore-preview">
        <h4>Preview</h4>
        <table>
          <thead><tr><th scope="col">Saved data</th><th scope="col">On this device</th><th scope="col">In backup</th></tr></thead>
          <tbody>
            <tr><th scope="row">Collection records</th><td>{preview.current.records}</td><td>{preview.incoming.records}</td></tr>
            <tr><th scope="row">Physical cards</th><td>{preview.current.physicalCards}</td><td>{preview.incoming.physicalCards}</td></tr>
            <tr><th scope="row">Assigned copies</th><td>{preview.current.assigned}</td><td>{preview.incoming.assigned}</td></tr>
            <tr><th scope="row">Decks</th><td>{preview.current.decks}</td><td>{preview.incoming.decks}</td></tr>
            <tr><th scope="row">Decklist entries</th><td>{preview.current.deckEntries}</td><td>{preview.incoming.deckEntries}</td></tr>
            <tr><th scope="row">Deck assignments</th><td>{preview.current.deckAssignments}</td><td>{preview.incoming.deckAssignments}</td></tr>
            <tr><th scope="row">Saved candidates</th><td>{preview.current.savedCandidates}</td><td>{preview.incoming.savedCandidates}</td></tr>
            <tr><th scope="row">Deck intents</th><td>{preview.current.deckIntents}</td><td>{preview.incoming.deckIntents}</td></tr>
            <tr><th scope="row">Tag corrections</th><td>{preview.current.tagCorrections}</td><td>{preview.incoming.tagCorrections}</td></tr>
          </tbody>
        </table>
        {preview.deckChanges.length > 0 && <ul aria-label="Deck changes">
          {preview.deckChanges.map(change => <li key={`${change.status}:${change.id}`}>{change.name}: {change.status === 'added' ? 'added from backup' : change.status === 'replaced' ? 'replaced by backup version' : 'removed (not in backup)'}</li>)}
        </ul>}
        <p>Backup made {preview.exportedAt ? new Date(preview.exportedAt).toLocaleString() : 'at an unknown time'} by MTG Manager {preview.applicationVersion}.</p>
        <p><strong>Step 1.</strong> Download a pre-restore backup of what is on this device now. Restore stays locked until you do.</p>
        <button className="management-button" disabled={busy} onClick={safeguard}>
          {safeguardRevision === null ? 'Download current backup first' : 'Download again'}
        </button>
        {safeguardRevision !== null && safeguardRevision !== preview.currentRevision && <p role="alert">Your collection changed after this preview. Choose the backup file again.</p>}
        <label className="restore-confirm">
          <input type="checkbox" checked={savedAcknowledged} disabled={busy || safeguardRevision === null} onChange={event => setSavedAcknowledged(event.currentTarget.checked)} />
          <span>I have saved the downloaded file somewhere I can find it.</span>
        </label>
        <p><strong>Step 2.</strong> Confirm the replacement.</p>
        <label className="restore-confirm">
          <input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.currentTarget.checked)} />
          <span>I understand this replaces my current data on this device.</span>
        </label>
        <button className="danger-button" disabled={!canReplace} onClick={replace}>Replace with backup</button>
      </div>}
    </section>

    {onRecalculate && <div className="retag-control"><button className="management-button" disabled={tagging || !state?.items.length} onClick={onRecalculate}>Recalculate Auto-Tags</button>{tagStatus && <p role="status">{tagStatus}</p>}</div>}
    <div className="danger-zone"><button className="danger-button" disabled={!state || tagging} onClick={onClear}>Clear Collection</button></div>
  </Dialog>;
}
