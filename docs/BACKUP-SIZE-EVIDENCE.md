# Backup size policy and evidence (Directive 008 §D)

## Policy

- One limit applies to **both** export and restore: **25 MiB (26,214,400 UTF-8 bytes)**, in `src/storage/collectionManagement.ts` (`BACKUP_SIZE_LIMIT_BYTES`).
- Export writes **compact** JSON (no indentation). The format is identical; it is about 37% smaller than the previous pretty-printed output at the same record count.
- Export measures the exact UTF-8 bytes that would be written. If they exceed the limit, the export is refused with an explicit message and no file is created. The app never offers a file that its own restore would refuse.
- Restore refuses any file above the same limit before parsing, measuring UTF-8 bytes (`TextEncoder`), not JavaScript string length.
- The limit is **not** increased. Device memory on iPhone has not been measured. An increase requires that measurement first (Directive 008 §D).

## Measurements

Synthetic collections (each record has its own card metadata and a ManaBox-style source row, with non-ASCII names). Measured by `tests/evidence/backupSize.mjs` in Node 22 (desktop runtime, not iPhone). Source: `docs/evidence/phase1a/backup-size-measurements.json`.

| Records | Export (compact) MiB | Previous pretty-printed MiB | Restorable | Parse and validate (ms) | Node heap growth (MB) |
|---|---|---|---|---|---|
| 1,000 | 1.00 | 1.58 | yes | 8 | 3 |
| 5,000 | 5.04 | 7.96 | yes | 35 | 15 |
| 10,000 | 10.08 | 15.93 | yes | 82 | 31 |
| 20,000 | 20.28 | 31.97 | yes | 169 | 46 |
| 24,000 | 24.36 | 38.39 | yes | 291 | 51 |
| 24,500 | 24.87 | 39.19 | yes | 187 | 59 |
| 25,000 | 25.38 | 39.99 | **no: export refused** | — | — |
| 26,000 | 26.40 | 41.60 | **no: export refused** | — | — |

**Largest supported tested backup: 24,500 records (24.87 MiB).**

Before this correction the export produced 25,000-record files of 39.99 MiB that the restore parser refused. That was a defect: the export did not guarantee restorability.

## Limitations

- **iPhone memory is not measured.** Node heap figures are a proxy only. Safari's memory limits and JavaScript engine behaviour differ, and no device or WebKit run was performed.
- **Chromium desktop restore of the largest file was not measured** in this increment; the browser suite covers small collections.
- **Collections above about 24,500 records cannot be exported as a restorable backup** under the current limit. The export says so explicitly. Raising the limit is a management decision that should follow an iPhone memory measurement.
- Parse time is a single run per size on a shared container; treat it as indicative.
