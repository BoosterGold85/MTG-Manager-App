import { useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { collectionRepository } from '../storage/collectionRepository';
import { collectionBackup, collectionStats, BACKUP_SIZE_LIMIT_BYTES } from '../storage/collectionManagement';
import { parseBackup, restoreBackup, restoreOutcome, restorePreview, roundTripBackup } from '../storage/collectionRestore';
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
  // Set once a restoration has committed. The dialog then stays locked until the user reloads.
  const [restored, setRestored] = useState<CollectionState | null>(null);
  // Set when the outcome of a replacement cannot be confirmed. Nothing else may run until the user reloads.
  const [uncertain, setUncertain] = useState(false);
  // File-selection feedback and export notices. Export is never blocked by these checks; they only report.
  const [fileStatus, setFileStatus] = useState('');
  const [dragging, setDragging] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ tone: 'ok' | 'warn'; message: string } | null>(null);
  // Single-flight guard: a second confirmation cannot start another transaction.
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
      // The file is written first. The check then says whether this build can read it back.
      const check = roundTripBackup(json);
      if (check.restorable) {
        const unresolved = check.completeness.unresolvedLines.length;
        setExportNotice(unresolved || check.completeness.unresolvedCommanderDecks.length
          ? { tone: 'warn', message: `Exported. This backup is structurally valid but incomplete: ${unresolved.toLocaleString()} decklist line${unresolved === 1 ? ' is' : 's are'} unresolved (kept, not linked to a printing)${check.completeness.unresolvedCommanderDecks.length ? `, and ${check.completeness.unresolvedCommanderDecks.length} deck${check.completeness.unresolvedCommanderDecks.length === 1 ? '' : 's'} have an unresolved commander` : ''}. Nothing was removed.` }
          : { tone: 'ok', message: 'Exported. This backup was checked and can be restored.' });
      } else {
        setExportNotice({ tone: 'warn', message: `Exported, but this build cannot read the file back: ${check.reason} Your data was exported unchanged. Keep this file and report this message.` });
      }
      return (JSON.parse(json) as { collection: CollectionState }).collection.revision;
    } finally { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }

  async function backup() {
    setBusy(true); setError('');
    try { await downloadBackup(); }
    catch (caught) {
      setError(caught instanceof Error && caught.name === 'BackupTooLargeError'
        ? caught.message
        : 'Could not export your backup. Allow downloads and site storage, then try again.');
    }
    finally { setBusy(false); }
  }

  async function chooseBackup(file: File | undefined) {
    if (!file) { setFileStatus('No file was selected. Nothing was changed.'); return; }
    setError(''); setRestore(null); setSafeguardRevision(null); setConfirmed(false); setSavedAcknowledged(false);
    setFileStatus(`Selected ${file.name} (${(file.size / 1048576).toFixed(2)} MB). Checking…`);
    if (file.size > BACKUP_SIZE_LIMIT_BYTES) {
      setError('This backup is larger than the 25 MB limit, so it cannot be restored. Nothing was changed.');
      setFileStatus(`${file.name} was not read: it is larger than the 25 MB limit.`);
      return;
    }
    setBusy(true);
    try {
      const parsed = parseBackup(await file.text());
      // Preview against a fresh read so the expected revision is the one actually stored now.
      const current = await collectionRepository.load();
      setRestore({ backup: parsed, preview: restorePreview(current, parsed, file.name, file.size) });
      setFileStatus(`${file.name} passed the integrity check. Review the preview below.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'This backup could not be read. Nothing was changed.';
      setError(message);
      setFileStatus(`${file.name} was not restored. ${message}`);
    } finally { setBusy(false); }
  }

  async function safeguard() {
    if (locked) return;
    setBusy(true); setError('');
    // Each safeguard is a new file: any earlier acknowledgment no longer applies to it.
    setSavedAcknowledged(false);
    setSafeguardRevision(null);
    try { setSafeguardRevision(await downloadBackup()); }
    catch (caught) {
      setError(caught instanceof Error && caught.name === 'BackupTooLargeError'
        ? `${caught.message} Replacement is locked until a safeguard can be saved.`
        : 'Could not save the pre-restore backup, so nothing was restored. Allow downloads and try again.');
    }
    finally { setBusy(false); }
  }

  async function replace() {
    if (!restore || replacing.current || uncertain || restored) return;
    replacing.current = true;
    setBusy(true); setError('');
    const expectedRevision = restore.preview.currentRevision;
    try {
      const next = await restoreBackup(collectionRepository, {
        backup: restore.backup, expectedRevision, safeguardRevision, confirmed,
      });
      setRestored(next);
      setRestore(null); setSafeguardRevision(null); setConfirmed(false); setSavedAcknowledged(false);
    } catch (caught) {
      // The write may have committed before the error surfaced. Read the store back before reporting.
      const reported = caught instanceof Error ? caught.message : 'Restore failed.';
      const candidate = restore.backup.state;
      const outcome = await restoreOutcome(collectionRepository, expectedRevision, { ...candidate, revision: expectedRevision + 1 });
      if (outcome === 'committed') {
        setRestored({ ...candidate, revision: expectedRevision + 1 });
        setRestore(null); setSafeguardRevision(null); setConfirmed(false); setSavedAcknowledged(false);
      } else if (outcome === 'not-committed') {
        setError(`${reported} Nothing was changed.`);
      } else {
        // Unknown: the app cannot tell whether the replacement was saved. Lock everything until a reload.
        setUncertain(true);
        setError(`${reported} The restore result could not be confirmed, so the binder is locked. Reload the page to check your binder. Do not change anything until you have checked it.`);
      }
    } finally { replacing.current = false; setBusy(false); }
  }

  const preview = restore?.preview;
  const locked = busy || !!restored || uncertain;
  const canReplace = !!restore && safeguardRevision !== null && safeguardRevision === restore.preview.currentRevision && savedAcknowledged && confirmed && !locked;

  return <Dialog titleId="manage-title" onClose={onClose} closeDisabled={locked} className="management-dialog">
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
    {exportNotice && <p role={exportNotice.tone === 'warn' ? 'alert' : 'status'} className={exportNotice.tone === 'warn' ? 'restore-warning' : undefined}>{exportNotice.message}</p>}
    <button className="primary-button" disabled={locked} onClick={backup}>{busy ? 'Working…' : 'Export Backup'}</button>
    <p className="restore-limit">Backups must be 25 MB or smaller to export and restore. How many records fit depends on each card's details and tags: in synthetic tests about 24,000 records fit. A larger collection cannot be exported as a restorable backup in this version, and replacement stays locked until a safeguard can be saved.</p>

    {uncertain ? <section className="restore-uncertain" aria-labelledby="restore-uncertain-title" role="alert">
      <h3 id="restore-uncertain-title">Restore result unknown</h3>
      <p>The app could not confirm whether the restore was saved. Everything is locked so that no stale data is used or changed.</p>
      <button className="primary-button" onClick={() => window.location.reload()}>Reload and check my binder</button>
    </section> : restored ? <section className="restore-complete" aria-labelledby="restore-done-title" role="status">
      <h3 id="restore-done-title">Backup restored</h3>
      <p>This device now holds {restored.items.length.toLocaleString()} collection records and {(restored.decks || []).length.toLocaleString()} decks from the backup. The restore is saved.</p>
      <p>Decks, ownership assignments, tag corrections and saved candidates were restored exactly as saved in the backup.</p>
      <p>Reload to show the restored binder. The dialog stays open until you do, so no other changes can be made on stale data.</p>
      <button className="primary-button" onClick={() => window.location.reload()}>Show my restored binder</button>
    </section> : <section className="restore-control" aria-labelledby="restore-title">
      <h3 id="restore-title">Restore from backup</h3>
      <p>Restoring replaces everything saved on this device: collection, decks, ownership assignments, tag corrections and saved candidates.</p>
      <div className={`restore-dropzone${dragging ? ' is-dragging' : ''}`}
        onDragOver={event => { if (!locked) { event.preventDefault(); setDragging(true); } }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); if (!locked) void chooseBackup(event.dataTransfer.files[0]); }}>
        <label className="restore-file">
          <span>Choose a backup file (.json) or drop it here</span>
          <input type="file" accept=".json,application/json" aria-label="Backup file" disabled={locked}
            onChange={event => { void chooseBackup(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
        </label>
      </div>
      {fileStatus && <p role="status" className="restore-file-status">{fileStatus}</p>}
      {preview && restore && <div className="restore-preview">
        <h4>Preview</h4>
        <p><strong>File:</strong> {preview.fileName || 'unnamed file'} · {(preview.sizeBytes / 1048576).toFixed(2)} MB</p>
        <p><strong>Backup:</strong> MTG Manager {preview.applicationVersion} · format {preview.formatVersion} · data schema {preview.schemaVersion} · exported {preview.exportedAt ? new Date(preview.exportedAt).toLocaleString() : 'at an unknown time'}</p>
        {restore.backup.completeness.unresolvedLines.length > 0 && <div className="restore-warning" role="status">
          <strong>Incomplete backup.</strong> {restore.backup.completeness.unresolvedLines.length.toLocaleString()} decklist line{restore.backup.completeness.unresolvedLines.length === 1 ? ' is' : 's are'} not linked to a card printing. They will be restored as unresolved lines, not removed: {restore.backup.completeness.unresolvedLines.slice(0, 8).map(l => `${l.line} (${l.deck})`).join('; ')}{restore.backup.completeness.unresolvedLines.length > 8 ? '; …' : ''}.
        </div>}
        {restore.backup.completeness.unresolvedCommanderDecks.length > 0 && <div className="restore-warning" role="status">
          <strong>Commander not linked:</strong> {restore.backup.completeness.unresolvedCommanderDecks.join('; ')}. These decks restore with their commander line unresolved.
        </div>}
        {preview.incoming.records === 0 && preview.replacesPopulated && <div className="restore-warning" role="alert">
          <strong>This backup is empty.</strong> Replacing will remove all {preview.current.records.toLocaleString()} collection records and {preview.current.decks.toLocaleString()} decks currently on this device.
        </div>}
        <table>
          <thead><tr><th scope="col">Saved data</th><th scope="col">On this device</th><th scope="col">In backup</th></tr></thead>
          <tbody>
            <tr><th scope="row">Collection records</th><td>{preview.current.records}</td><td>{preview.incoming.records}</td></tr>
            <tr><th scope="row">Physical cards (owned)</th><td>{preview.current.physicalCards}</td><td>{preview.incoming.physicalCards}</td></tr>
            <tr><th scope="row">Assigned copies</th><td>{preview.current.assigned}</td><td>{preview.incoming.assigned}</td></tr>
            <tr><th scope="row">Unassigned copies</th><td>{preview.current.unassigned}</td><td>{preview.incoming.unassigned}</td></tr>
            <tr><th scope="row">Decks</th><td>{preview.current.decks}</td><td>{preview.incoming.decks}</td></tr>
            <tr><th scope="row">Decklist entries</th><td>{preview.current.deckEntries}</td><td>{preview.incoming.deckEntries}</td></tr>
            <tr><th scope="row">Deck assignments</th><td>{preview.current.deckAssignments}</td><td>{preview.incoming.deckAssignments}</td></tr>
            <tr><th scope="row">Saved candidates</th><td>{preview.current.savedCandidates}</td><td>{preview.incoming.savedCandidates}</td></tr>
            <tr><th scope="row">Deck intents</th><td>{preview.current.deckIntents}</td><td>{preview.incoming.deckIntents}</td></tr>
            <tr><th scope="row">Tag corrections</th><td>{preview.current.tagCorrections}</td><td>{preview.incoming.tagCorrections}</td></tr>
          </tbody>
        </table>
        <p><strong>Record changes:</strong> {preview.records.added} added · {preview.records.removed} removed · {preview.records.quantityChanged} quantity changed · {preview.records.unchanged} unchanged.</p>
        {preview.deckChanges.length > 0 && <ul aria-label="Deck changes">
          {preview.deckChanges.map(change => <li key={`${change.status}:${change.id}`}>{change.name}: {change.status === 'added' ? 'added from backup' : change.status === 'replaced' ? 'replaced by backup version' : 'removed (not in backup)'}</li>)}
        </ul>}
        <p><strong>Step 1.</strong> Download a pre-restore backup of what is on this device now. Restore stays locked until you do.</p>
        <button className="management-button" disabled={locked} onClick={safeguard}>
          {safeguardRevision === null ? 'Download current backup first' : 'Download again'}
        </button>
        {safeguardRevision !== null && safeguardRevision !== preview.currentRevision && <p role="alert">Your collection changed after this preview. Choose the backup file again.</p>}
        <label className="restore-confirm">
          <input type="checkbox" checked={savedAcknowledged} disabled={locked || safeguardRevision === null} onChange={event => setSavedAcknowledged(event.currentTarget.checked)} />
          <span>I have saved the downloaded file somewhere I can find it.</span>
        </label>
        <p><strong>Step 2.</strong> Confirm the replacement.</p>
        <label className="restore-confirm">
          <input type="checkbox" checked={confirmed} disabled={locked} onChange={event => setConfirmed(event.currentTarget.checked)} />
          <span>I understand this replaces my current data on this device.</span>
        </label>
        <button className="danger-button" disabled={!canReplace} onClick={replace}>Replace with backup</button>
      </div>}
    </section>}

    {onRecalculate && <div className="retag-control"><button className="management-button" disabled={locked || tagging || !state?.items.length} onClick={onRecalculate}>Recalculate Auto-Tags</button>{tagStatus && <p role="status">{tagStatus}</p>}</div>}
    <div className="danger-zone"><button className="danger-button" disabled={!state || locked || tagging} onClick={onClear}>Clear Collection</button></div>
  </Dialog>;
}
