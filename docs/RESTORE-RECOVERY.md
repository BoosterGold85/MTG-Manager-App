# Backup and recovery procedure

MTG Manager keeps your collection and decks only in this browser (IndexedDB). A backup is a single JSON file you save yourself. Restoring a backup replaces everything saved on this device.

## Make a backup

1. Open **Manage Collection**.
2. Select **Export Backup**. A file named `mtg-manager-backup-YYYY-MM-DD.json` downloads.
3. Keep at least one copy somewhere else (another drive or cloud folder you control). Keep your original ManaBox CSV exports as well.

The backup contains your collection records, physical-copy quantities, decks, decklist entries, ownership assignments, tag corrections, saved upgrade candidates, deck intents and card metadata. It does not contain your ManaBox CSV files.

## Restore a backup

1. Open **Manage Collection** and scroll to **Restore from backup**.
2. Choose the `.json` file.
3. Read the **Preview**. It compares what is on this device with what the backup contains, and lists every deck as *added*, *replaced* or *removed*.
4. **Step 1:** select **Download current backup first**. This saves what is on this device right now, so you can undo the restore. The Replace button stays locked until this is done.
5. **Step 2:** tick *I understand this replaces my current data on this device*, then select **Replace with backup**.
6. The app confirms how many records and decks were restored and reloads the binder.

If your collection changes after the preview (for example, another MTG Manager tab saves), the app asks you to choose the backup file again. Nothing is replaced in that case.

### Undo a restore

Restore the **pre-restore backup** from step 4 using the same procedure.

## What is refused, and why

Nothing is written when a file is refused:

- Not valid JSON, or not an MTG Manager backup.
- Made by a newer version of MTG Manager (update the app first).
- Failing integrity checks: for example, a deck assignment that points to a collection record missing from the backup, or allocated copy totals that do not add up. The app reports that the backup failed integrity checks.
- Larger than 25 MB.

## Known limitation: a damaged store cannot be restored in the app

If stored data on this device fails the app's integrity checks, the binder shows **"The binder couldn't open"** and Manage Collection is disabled. The app will not overwrite data it cannot read, so restore is not available from that screen. Until this is changed (tracked as Phase 1E in `docs/MANAGEMENT-RECORD.md`):

1. Do not clear site data or reinstall the browser.
2. Keep your most recent backup file and original ManaBox exports.
3. Report the message shown on the screen.

## Collection reimport is different from restore

Importing a ManaBox CSV adds or updates collection records from that export. It does not restore decks, ownership assignments, tag corrections or saved candidates. Use a JSON backup for full recovery.

## Backup format

- `application`: `"MTG Manager"`.
- `applicationVersion`: the app version that wrote the file (read from the package version).
- `formatVersion`: `2` for files written by this version. Files without it (older 0.6.x exports) remain restorable.
- `schemaVersion`: `1`. Restore accepts only schema 1.
- `collection`: the complete saved collection state, including its own `revision`, which restore ignores in favour of the next revision on the device.
