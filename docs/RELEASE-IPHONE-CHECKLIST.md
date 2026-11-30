# Release checklist: physical iPhone (owner-operated)

Run on your own iPhone, in Safari, on the **release candidate preview URL**. Use your real collection only for the read-only checks. Keep a copy of your ManaBox export and a fresh backup before anything that changes data. The assistant cannot run this checklist: Chromium emulation and WebKit in a test runner are not device evidence.

Record each result as PASS, FAIL or NOT RUN, with the iPhone model and iOS version, and send the list back.

## 0. Before you start
- [ ] Keep your ManaBox CSV export somewhere safe.
- [ ] Export a backup from Manage Collection (this is also the check in step 3).
- [ ] Note the file size shown in Files (MB).

## 1. Import (fix in PR for `claude/import-lookup-fix`)
- [ ] Import your full ManaBox CSV. Confirm it completes past row 1 and reports all rows (for example 4,531).
- [ ] If an interruption happens, the message shows the proxy's reason, and "Retry unresolved" resumes it.
- [ ] Record: rows imported, time taken, any message text in full.

## 2. Dialog entrance (Phase 1B)
- [ ] Open a card's details and the Add Card dialog. Text is fully legible while the dialog slides in, with no fade.
- [ ] Close with the X, with Escape on a keyboard, and by tapping outside. Each closes the dialog.
- [ ] Reduced Motion on (Settings, Accessibility): dialogs appear without animation.

## 3. Backup, restore and large backups (Phase 1A)
- [ ] Export Backup: it downloads. Note the file size.
- [ ] Choose that backup file in Manage Collection. The preview shows the file name, version, records, decks and the empty-backup warning when relevant.
- [ ] "Download current backup first" downloads a safeguard. Restore stays locked until you tick "I have saved the downloaded file" and "I understand this replaces…".
- [ ] Restore only with the safeguard and your ManaBox CSV saved. After success, "Show my restored binder" reloads and shows the restored data. Dialog cannot be closed before that.
- [ ] Large-backup memory: with other apps closed, note whether preview and restore complete, or whether Safari reloads or warns.
- [ ] If your export is above 22 MB, report the size. ENG-017 becomes a release blocker.

## 4. Recovery of unreadable stored data (ENG-016)
Only if you are comfortable with this step. Recovery replaces stored data. Do not run it on your only copy.
- [ ] Recovery is shown only when the stored data cannot be read. Normal use should never show it.
- [ ] If you can test it safely, preview "Preserve damaged data": the file downloads, and the replace button stays disabled until the saved-file acknowledgment, a valid backup, and the typed phrase REPLACE DAMAGED DATA are all done.

## 5. Accessibility spot checks
- [ ] VoiceOver on: the dialog title and focus are announced when a dialog opens.
- [ ] Touch targets: the acknowledgment checkboxes are easy to tap.

## Report back
Send: the iPhone model and iOS version, each section's results, and the full text of any message that appeared. Attach screenshots of any failure.
