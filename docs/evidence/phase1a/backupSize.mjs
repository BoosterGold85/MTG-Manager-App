/* global process, console, structuredClone, performance, global */
// Backup size and parse-cost measurement on synthetic collections (Directive 008 §1D).
// Usage: node tests/evidence/backupSize.mjs <restore.mjs> <fixture.mjs> <outJson> [counts...]
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [, , restorePath, fixturePath, outJson, ...rest] = process.argv;
const counts = rest.length ? rest.map(Number) : [1000, 5000, 10000, 25000];
const { parseBackup, utf8ByteLength } = await import(pathToFileURL(restorePath).href);
const { standardFixture } = await import(pathToFileURL(fixturePath).href);
const template = standardFixture().state;
const card = template.metadata[Object.keys(template.metadata)[0]];
const SETS = ['mh3', 'otj', 'blb', 'woe', 'lci', 'mkm', 'one', 'dmu', 'vow', 'neo'];
const FINISHES = ['nonfoil', 'foil', 'etched'];

// Builds a synthetic state with n collection records, each with its own card metadata and a ManaBox-style source row.
function synthetic(n) {
  const metadata = {}; const items = [];
  for (let i = 0; i < n; i++) {
    const id = `synthetic-${i}`;
    metadata[id] = { ...structuredClone(card), scryfallId: id, oracleId: `oracle-${i}`, name: `Synthetic Card ${i} (ö ✓ 漢)`, aliases: [`Alias ${i}`] };
    const finish = FINISHES[i % 3];
    const qty = 1 + (i % 4);
    const assigned = 0;
    items.push({
      id: `record-${i}`, scryfallId: id, setCode: SETS[i % SETS.length], collectorNumber: String(100 + i),
      finish, language: 'en', condition: 'near_mint', binderName: 'Main', binderType: 'binder',
      quantityOwned: qty, quantityAssigned: assigned, quantityUnassigned: qty,
      sourceRows: [{ 'Binder Name': 'Main', 'Binder Type': 'binder', Name: `Synthetic Card ${i} (ö ✓ 漢)`, 'Set code': SETS[i % SETS.length], 'Set name': 'Synthetic Set Name', 'Collector number': String(100 + i), Foil: finish, Rarity: 'rare', Quantity: String(qty), 'ManaBox ID': String(1000000 + i), 'Scryfall ID': id, Language: 'en', Condition: 'near_mint' }],
    });
  }
  return { ...structuredClone(template), revision: 1, items, metadata, decks: [], intelligence: undefined, nameMatches: {}, unresolved: [], lastImport: { filename: 'synthetic.csv', importedAt: '2026-11-30T00:00:00.000Z', totalRows: n, recognized: n, newRecords: n, updated: 0, unchanged: 0, duplicates: 0, problematic: 0, copies: n } };
}

const results = [];
for (const n of counts) {
  const state = synthetic(n);
  // The export format is compact JSON (collectionBackup). Measure and restore exactly those bytes.
  const envelope = JSON.stringify({ application: 'MTG Manager', applicationVersion: '0.6.26', formatVersion: 2, exportedAt: new Date().toISOString(), schemaVersion: 1, collection: state });
  const bytes = utf8ByteLength(envelope);
  const chars = envelope.length;
  const prettyBytes = utf8ByteLength(JSON.stringify({ application: 'MTG Manager', formatVersion: 2, schemaVersion: 1, collection: state }, null, 2));
  global.gc?.();
  const heapBefore = process.memoryUsage().heapUsed;
  const started = performance.now();
  let ok = true, error = '';
  try { parseBackup(envelope); } catch (e) { ok = false; error = e.message; }
  const parseMs = Math.round(performance.now() - started);
  const heapDeltaMB = Math.round((process.memoryUsage().heapUsed - heapBefore) / 1048576);
  results.push({ records: n, exportFormat: 'compact', utf8Bytes: bytes, exportMiB: +(bytes / 1048576).toFixed(2), prettyMiBForComparison: +(prettyBytes / 1048576).toFixed(2), utf16Length: chars, restorable: ok, parseValidateMs: parseMs, nodeHeapDeltaMB: heapDeltaMB, error });
  console.log(JSON.stringify(results.at(-1)));
}
writeFileSync(outJson, JSON.stringify({ measuredAt: new Date().toISOString(), node: process.version, results }, null, 2));
