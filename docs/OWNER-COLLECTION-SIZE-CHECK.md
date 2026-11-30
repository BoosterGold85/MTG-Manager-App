# Owner-operated collection size check

Run this on **your own device, with your own collection**, before the Phase 1A release. The assistant does not read or copy your collection. Only you record the result.

## Steps

1. Open MTG Manager in the browser you normally use with your collection.
2. Open **Manage Collection** and select **Export Backup**. Keep the downloaded file.
3. Check the file size:
   - **macOS:** select the file in Finder and press Cmd+I (Get Info) and note the Size line.
   - **Windows:** right-click the file, Properties, and note Size.
   - **iPhone:** open the file in Files, press and hold it, choose Get Info or Details, and note the size.
4. Convert to MiB: bytes ÷ 1,048,576. Round to one decimal.
5. Record the result in the release checklist: "Owner backup size: ___ MiB, collection records ___."
6. Restore the file to test that it works only if you are comfortable doing so. Restore replaces what is on the device, so first keep a copy of this backup and your ManaBox export.

## Interpreting the result

| Size | Meaning |
|---|---|
| Up to 22 MiB | Fits with margin. ENG-017 stays deferred. |
| Above 22 MiB and up to 25 MiB | Fits, but close to the limit. ENG-017 becomes a release blocker. Tell the assistant before release. |
| Above 25 MiB | The app cannot export a restorable backup. Release is blocked until ENG-017 is decided. |

Your collection's size depends on its card metadata and tag data, not only its record count. Use your real file, not an estimate.
