import { useEffect, useRef, useState } from 'react';
import '../styles/recovery.css';
import { parseBackup } from '../storage/collectionRestore';
import type { ParsedBackup } from '../storage/collectionRestore';
import {
  classifyRecord, readRawRecord, preserveDamagedRecord, preservationFile, replaceDamagedRecord, verifyOutcome,
  PreservationRefused, DamagedDataChanged, NotEligibleForRecovery, CONFIRMATION_PHRASE,
  MAX_PRESERVED_BYTES,
} from '../storage/recovery';
import type { Preserved } from '../storage/recovery';

// Shown when the stored collection cannot be opened. Destructive recovery is offered only for readable
// corruption. Temporary access failures and newer schema versions never reach the replacement path.
type Phase =
  | { kind: 'checking' }
  | { kind: 'access'; message: string }
  | { kind: 'future'; message: string }
  | { kind: 'readable'; message: string }
  | { kind: 'missing' }
  | { kind: 'corrupt'; reason: string };

export function RecoveryPanel() {
  const [phase, setPhase] = useState<Phase>({ kind: 'checking' });
  const [preserved, setPreserved] = useState<Preserved | null>(null);
  const [preserveError, setPreserveError] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [backup, setBackup] = useState<ParsedBackup | null>(null);
  const [backupFile, setBackupFile] = useState<{ name: string; size: number } | null>(null);
  const [backupError, setBackupError] = useState('');
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ kind: 'recovered' | 'unknown' | 'unchanged'; message: string } | null>(null);
  const working = useRef(false);

  // Classify the stored record as soon as the panel mounts (the error state of the binder).
  useEffect(() => { void check(); }, []);

  async function check() {
    setPhase({ kind: 'checking' });
    try {
      const raw = await readRawRecord();
      const c = classifyRecord(raw);
      if (c.kind === 'missing') setPhase({ kind: 'missing' });
      else if (c.kind === 'future-schema') setPhase({ kind: 'future', message: 'This data was saved by a newer version of MTG Manager. Update the app before recovering. Nothing was changed.' });
      else if (c.kind === 'valid') setPhase({ kind: 'readable', message: 'The stored collection now reads correctly. Reload to open your binder.' });
      else setPhase({ kind: 'corrupt', reason: c.reason });
    } catch (error) {
      setPhase({ kind: 'access', message: error instanceof Error ? error.message : 'Browser storage is unavailable. Nothing was changed. Try again.' });
    }
  }

  async function preserve() {
    if (working.current) return;
    working.current = true; setBusy(true); setPreserveError('');
    try {
      const raw = await readRawRecord();
      const next = await preserveDamagedRecord(raw);
      const text = preservationFile(next);
      if (new TextEncoder().encode(text).byteLength > MAX_PRESERVED_BYTES) throw new PreservationRefused('the preserved file would exceed the 25 MB limit');
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `mtg-manager-damaged-record-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setPreserved(next); setAcknowledged(false);
    } catch (error) {
      setPreserved(null);
      setPreserveError(error instanceof PreservationRefused
        ? `${error.message} Recovery is refused. Keep your most recent backup file and your ManaBox exports, do not clear site data, and report this message.`
        : 'The damaged data could not be preserved. Recovery is refused. Try again; nothing was changed.');
    } finally { working.current = false; setBusy(false); }
  }

  async function chooseBackup(file: File | undefined) {
    if (!file) return;
    setBackupError(''); setBackup(null); setBackupFile(null);
    try { setBackup(parseBackup(await file.text())); setBackupFile({ name: file.name, size: file.size }); }
    catch (error) { setBackupError(error instanceof Error ? error.message : 'This backup could not be read. Nothing was changed.'); }
  }

  async function replace() {
    if (!preserved || !backup || working.current || outcome) return;
    working.current = true; setBusy(true);
    try {
      const next = await replaceDamagedRecord(preserved, backup.state);
      setOutcome({ kind: 'recovered', message: `Recovered. The restored collection (${next.items.length} records, ${(next.decks || []).length} decks) is saved. Reload to open your binder.` });
    } catch (error) {
      if (error instanceof NotEligibleForRecovery) {
        setPreserved(null); setAcknowledged(false); setPhrase('');
        setOutcome({ kind: 'unchanged', message: error.message });
      } else if (error instanceof DamagedDataChanged) {
        setPreserved(null); setAcknowledged(false); setPhrase('');
        setOutcome({ kind: 'unchanged', message: 'The damaged data changed after it was preserved, so nothing was replaced. Preserve the current data again to continue.' });
      } else {
        // Access or write failure: check the stored value against the exact intended state before reporting.
        const state = await verifyOutcome(preserved, backup.state);
        if (state === 'unchanged') setOutcome({ kind: 'unchanged', message: 'The replacement did not happen. Nothing was changed.' });
        else if (state === 'recovered') setOutcome({ kind: 'recovered', message: 'Recovered. The restored collection is saved. Reload to open your binder.' });
        else setOutcome({ kind: 'unknown', message: 'The result could not be confirmed, so everything is locked. Reload the page to check your binder. Do not change anything until you have checked it.' });
      }
    } finally { working.current = false; setBusy(false); }
  }

  const reloadButton = (label: string) => <button className="primary-button" onClick={() => window.location.reload()}>{label}</button>;

  if (phase.kind === 'checking') return <div className="recovery-panel" role="status"><p>Checking the stored data…</p></div>;
  if (phase.kind === 'access') return <div className="recovery-panel" role="alert"><p>{phase.message}</p><button className="primary-button" onClick={check}>Try again</button></div>;
  if (phase.kind === 'future') return <div className="recovery-panel" role="alert"><p>{phase.message}</p></div>;
  if (phase.kind === 'readable') return <div className="recovery-panel" role="status"><p>{phase.message}</p>{reloadButton('Reload')}</div>;
  if (phase.kind === 'missing') return <div className="recovery-panel" role="status"><p>No stored collection was found. Import a ManaBox export or restore a backup.</p></div>;

  if (outcome) {
    return <div className="recovery-panel" role={outcome.kind === 'recovered' ? 'status' : 'alert'}>
      <p>{outcome.message}</p>{reloadButton('Reload and check my binder')}
    </div>;
  }

  return <section className="recovery-panel" aria-labelledby="recovery-title">
    <h3 id="recovery-title">Recover stored data</h3>
    <p>The stored collection cannot be read. Recovery replaces the unreadable stored data with a backup you choose. The damaged data is not sent anywhere.</p>
    <p className="recovery-reason">Reason: {phase.reason}</p>
    <p><strong>Step 1.</strong> Preserve the damaged data. This downloads a file with the exact stored value. Keep it: it is the only copy of that data.</p>
    <button className="management-button" disabled={busy} onClick={() => void preserve()}>{preserved ? 'Preserve again' : 'Preserve damaged data'}</button>
    {preserveError && <p role="alert">{preserveError}</p>}
    {preserved && <label className="restore-confirm">
      <input type="checkbox" checked={acknowledged} disabled={busy} onChange={e => setAcknowledged(e.currentTarget.checked)} />
      <span>I have saved the preserved damaged-record file.</span>
    </label>}
    <p><strong>Step 2.</strong> Choose a valid backup. It is checked before anything is replaced. Recovery without a valid backup is not supported.</p>
    <label className="restore-file">
      <span>Choose a backup file (.json)</span>
      <input type="file" accept=".json,application/json" aria-label="Backup file" disabled={busy || !preserved || !acknowledged}
        onChange={e => { void chooseBackup(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
    </label>
    {backupError && <p role="alert">{backupError}</p>}
    {backup && backupFile && <div className="recovery-preview" aria-label="Replacement preview">
      <p><strong>Backup file:</strong> {backupFile.name || 'unnamed file'} · {(backupFile.size / 1048576).toFixed(2)} MB</p>
      <p><strong>Made by:</strong> MTG Manager {backup.applicationVersion} · format {backup.formatVersion} · data schema {backup.schemaVersion} · exported {backup.exportedAt ? new Date(backup.exportedAt).toLocaleString() : 'at an unknown time'}</p>
      <p><strong>Will restore:</strong> {backup.state.items.length.toLocaleString()} collection records, {(backup.state.items.reduce((n, item) => n + item.quantityOwned, 0)).toLocaleString()} physical cards, {(backup.state.decks || []).length.toLocaleString()} decks.</p>
      <p className="recovery-warning"><strong>This replaces the unreadable stored data on this device.</strong> The preserved damaged-record file is the only copy of that data.</p>
    </div>}
    <p><strong>Step 3.</strong> Type <code>{CONFIRMATION_PHRASE}</code> to confirm that the damaged data will be replaced.</p>
    <input type="text" aria-label="Typed confirmation" value={phrase} disabled={busy || !backup} autoComplete="off" onChange={e => setPhrase(e.currentTarget.value)} />
    <button className="danger-button" disabled={busy || !preserved || !acknowledged || !backup || phrase !== CONFIRMATION_PHRASE} onClick={() => void replace()}>Replace damaged data</button>
  </section>;
}
