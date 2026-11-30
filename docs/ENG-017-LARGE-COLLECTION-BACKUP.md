# ENG-017: Large Collection Backup Scalability

**Status:** deferred assignment. **Becomes a release blocker** if the owner's collection approaches or exceeds the 25 MiB limit (Directive 009 §3). **Not implemented.** Compression, streaming formats and storage migrations require a separate assignment and are explicitly out of scope here.

## Problem

Backups are a single JSON document. The restore parser and the export both hold the whole document in memory. The limit is 25 MiB UTF-8 for both export and restore (`BACKUP_SIZE_LIMIT_BYTES`). In synthetic measurements (`docs/BACKUP-SIZE-EVIDENCE.md`), about 24,500 records fit. Capacity varies with card metadata and tag data, so the real limit for a given collection may be lower.

## Measured constraints

- Compact export: 1.00 MiB at 1,000 records; 24.87 MiB at 24,500 records; over the limit at 25,000.
- Node parse-and-validate of 24,500 records: about 187 ms, about 59 MB heap growth (desktop proxy only).
- iPhone memory behaviour for this size is **not measured**.

## Options (for the assignment, not decided)

1. Raise the limit after an iPhone memory measurement (smallest change; limited headroom).
2. Compression (for example gzip via `CompressionStream`). Needs a format version, a decompression path, and tests on iPhone Safari.
3. Streaming export and restore in record chunks. Needs a format that can be validated incrementally, and changes the parser.
4. Split backups by binder or deck. Needs a restore procedure that merges parts safely.

Each option changes the backup format and needs an explicit compatibility plan for existing 0.6.x and format-2 files.

## Release trigger

The owner measures their own backup with `docs/OWNER-COLLECTION-SIZE-CHECK.md`. If the exported file is above 22 MiB (about 88% of the limit), ENG-017 becomes a release blocker and the options above must be decided first.

## Non-goals

No storage migration, no change to the IndexedDB schema, no change to scoring.
