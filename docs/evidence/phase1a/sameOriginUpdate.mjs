/* global process, console, setTimeout, indexedDB, localStorage */
// Same-origin update and rollback evidence (Directive 007 §3).
// Usage: node tests/evidence/sameOriginUpdate.mjs <fixture.mjs> <baselineDist> <phase1aDist> <evidenceDir>
// Serves the ORIGINAL build and the Phase 1A build on one origin, in one browser profile, and verifies that
// stored data, decks, assignments, corrections, saved candidates and unrelated storage sentinels survive
// update and rollback. It also restores a backup produced by the ORIGINAL application.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [, , fixturePath, baselineDist, phase1aDist, evidenceDir] = process.argv;
const PORT = 4190;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const REPO = '/home/user/MTG-Manager-App';
mkdirSync(evidenceDir, { recursive: true });

const checks = [];
const check = (id, pass, detail = '') => { checks.push({ id, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${detail}`); };

import { connect } from 'node:net';
function portOpen() {
  return new Promise(resolve => {
    const socket = connect(PORT, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}
async function waitForPort(up) {
  // Waits until the TCP port is open (up) or closed (!up).
  for (let i = 0; i < 120; i++) {
    if ((await portOpen()) === up) return;
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(up ? 'server did not start' : 'server did not stop');
}
function serve(dir) {
  const child = spawn('npx', ['vite', 'preview', '--outDir', dir, '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: REPO, stdio: 'ignore', detached: true });
  return waitForPort(true).then(() => child);
}
async function stop(child) {
  try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already exited */ }
  await waitForPort(false);
}

// Same helpers the browser suite uses, reproduced here so this driver is self-contained.
const readState = page => page.evaluate(() => new Promise((resolve, reject) => {
  const request = indexedDB.open('mtg-manager-collection', 1);
  request.onsuccess = () => {
    const db = request.result; const tx = db.transaction('state', 'readonly'); const get = tx.objectStore('state').get('collection');
    tx.oncomplete = () => { db.close(); resolve(get.result); }; tx.onerror = () => reject(tx.error);
  };
  request.onerror = () => reject(request.error);
}));
const writeState = (page, s) => page.evaluate(state => new Promise((resolve, reject) => {
  const request = indexedDB.open('mtg-manager-collection', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('state');
  request.onsuccess = () => {
    const db = request.result; const tx = db.transaction('state', 'readwrite'); tx.objectStore('state').put(state, 'collection');
    tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
  };
}), s);
const writeSentinels = page => page.evaluate(() => {
  localStorage.setItem('mtg-evidence-sentinel', 'unrelated-local-value');
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mtg-evidence-sentinel-db', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('s');
    request.onsuccess = () => {
      const db = request.result; const tx = db.transaction('s', 'readwrite'); tx.objectStore('s').put('unrelated-idb-value', 'k');
      tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
    };
  });
});
const readSentinels = page => page.evaluate(() => new Promise((resolve, reject) => {
  const local = localStorage.getItem('mtg-evidence-sentinel');
  const request = indexedDB.open('mtg-evidence-sentinel-db', 1);
  request.onsuccess = () => {
    const db = request.result; const tx = db.transaction('s', 'readonly'); const get = tx.objectStore('s').get('k');
    tx.oncomplete = () => { db.close(); resolve({ local, idb: get.result }); }; tx.onerror = () => reject(tx.error);
  };
  request.onerror = () => reject(request.error);
}));
const withoutRevision = s => { const c = { ...s }; delete c.revision; return c; };

async function exportBackup(page, path) {
  await page.getByRole('button', { name: 'Manage Collection', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Backup', exact: true }).click();
  await (await download).saveAs(path);
  await page.keyboard.press('Escape');
}

const fixture = (await import(pathToFileURL(fixturePath).href)).standardFixture();

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await context.newPage();
const historicalBackup = join(evidenceDir, 'backup-from-original-v0.6.26-2a665f0.json');
const restoredBackupPath = join(evidenceDir, 'phase1a-export-after-restore.json');

let snapshot; let sentinelsBefore;
try {
  // 1. Original build: establish synthetic data and unrelated sentinels.
  let server = await serve(baselineDist);
  await page.goto(ORIGIN + '/');
  await writeState(page, { ...fixture.state, revision: 1 });
  await writeSentinels(page);
  await page.reload();
  await page.getByText('YOUR COLLECTION', { exact: true }).waitFor();
  snapshot = await readState(page);
  sentinelsBefore = await readSentinels(page);
  check('original-seeded-state-stored', snapshot && snapshot.items.length === fixture.state.items.length, `${snapshot.items.length} records`);

  // 2. Historical backup produced by the ORIGINAL application.
  await exportBackup(page, historicalBackup);
  const historical = JSON.parse(readFileSync(historicalBackup, 'utf8'));
  check('historical-backup-from-original', historical.application === 'MTG Manager' && historical.formatVersion === undefined,
    `applicationVersion=${historical.applicationVersion} (original hardcoded value), formatVersion absent`);
  check('historical-backup-equals-stored-state', JSON.stringify(withoutRevision(historical.collection)) === JSON.stringify(withoutRevision(snapshot)),
    'backup collection equals stored state excluding revision');
  await stop(server);

  // 3. Same-origin update: replace served assets with the Phase 1A build, same origin, same profile.
  server = await serve(phase1aDist);
  await page.goto(ORIGIN + '/');
  await page.getByText('YOUR COLLECTION', { exact: true }).waitFor();
  const afterUpdate = await readState(page);
  check('update-stored-state-identical', JSON.stringify(afterUpdate) === JSON.stringify(snapshot), 'authoritative record byte-equal after update');
  check('update-decks-and-assignments-preserved',
    JSON.stringify(afterUpdate.decks) === JSON.stringify(snapshot.decks) && JSON.stringify(afterUpdate.items) === JSON.stringify(snapshot.items));
  check('update-candidates-and-corrections-preserved',
    JSON.stringify(afterUpdate.decks?.map(d => d.savedCandidates)) === JSON.stringify(snapshot.decks?.map(d => d.savedCandidates)) &&
    JSON.stringify(afterUpdate.intelligence) === JSON.stringify(snapshot.intelligence));
  check('update-sentinels-unchanged', JSON.stringify(await readSentinels(page)) === JSON.stringify(sentinelsBefore));
  check('update-app-opens', await page.locator('.card-tile').count() > 0, `${await page.locator('.card-tile').count()} tiles rendered`);

  // 4. Restore the ORIGINAL application's backup with the Phase 1A build.
  await page.getByRole('button', { name: 'Manage Collection', exact: true }).click();
  await page.getByLabel('Backup file').setInputFiles(historicalBackup);
  await page.getByRole('heading', { name: 'Preview', exact: true }).waitFor();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download current backup first', exact: true }).click();
  await (await dl).saveAs(join(evidenceDir, 'pre-restore-safeguard-phase1a.json'));
  await page.getByRole('checkbox', { name: /I have saved the downloaded file/ }).check();
  await page.getByRole('checkbox', { name: /I understand this replaces/ }).check();
  await page.getByRole('button', { name: 'Replace with backup', exact: true }).click();
  await page.getByRole('heading', { name: 'Backup restored', exact: true }).waitFor();
  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Show my restored binder', exact: true }).click();
  await reloaded;
  await page.getByText('YOUR COLLECTION', { exact: true }).waitFor();
  const restored = await readState(page);
  check('historical-restore-strict-equality', JSON.stringify(withoutRevision(restored)) === JSON.stringify(withoutRevision(historical.collection)),
    'restored authoritative state equals the original-build backup excluding revision');
  check('historical-restore-revision-once', restored.revision === afterUpdate.revision + 1, `${afterUpdate.revision} -> ${restored.revision}`);
  await exportBackup(page, restoredBackupPath);
  await stop(server);

  // 5. Rollback: serve the ORIGINAL build again on the same origin.
  server = await serve(baselineDist);
  await page.goto(ORIGIN + '/');
  await page.getByText('YOUR COLLECTION', { exact: true }).waitFor();
  const afterRollback = await readState(page);
  check('rollback-stored-state-identical', JSON.stringify(afterRollback) === JSON.stringify(restored), 'restored state read unchanged by original build');
  check('rollback-decks-assignments-candidates-preserved',
    JSON.stringify(afterRollback.decks) === JSON.stringify(restored.decks) && JSON.stringify(afterRollback.decks?.map(d => d.savedCandidates)) === JSON.stringify(restored.decks?.map(d => d.savedCandidates)));
  check('rollback-sentinels-unchanged', JSON.stringify(await readSentinels(page)) === JSON.stringify(sentinelsBefore));
  check('rollback-app-opens', await page.locator('.card-tile').count() > 0);
  await stop(server);
} catch (error) {
  check('driver-completed', false, error instanceof Error ? error.message : String(error));
} finally {
  await browser.close();
  writeFileSync(join(evidenceDir, 'same-origin-results.json'), JSON.stringify({ origin: ORIGIN, checks }, null, 2));
  const failed = checks.filter(c => !c.pass).length;
  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  process.exitCode = failed ? 1 : 0;
}
