# The Couch Committee

[Open the personal tracker](https://kgsucf.github.io/couch-committee/). See [the baseline](BASELINE.md) for the separate, preserved course project.

## One-time website setup

1. Create a Google Cloud project under the household owner's personal account. Enable Google Drive API and Google Picker API.
2. In Google Auth Platform set up Branding with the app name and support email. Choose External, Testing and add the owner and each invited viewer as test users. Under Data Access select only https://www.googleapis.com/auth/drive.file.
3. Create a Web application OAuth client. The authorized JavaScript origin is https://kgsucf.github.io (no path). Use the public client ID in google-config.mjs. Never publish a client secret, password, token or downloaded credential file.
4. For the viewer chooser, create a browser API key restricted to websites matching https://kgsucf.github.io/* and to Google Picker API only. Use that restricted browser key as pickerKey in google-config.mjs. It will be visible in the public webpage. The owner connection works independently of the chooser.
5. Test with a disposable rating. Confirm that Drive shows Couch Committee/viewing-history.json, wait for the saved message and reconnect on another device. Share only the JSON file with a specific Google account as Viewer. Keep General access restricted and the parent folder private. Verify a viewer can open it using Open a shared household and cannot edit. Undo or clear the trial entry before using it for real.

## Everyday use

Connect on each visit. Owner sign-in finds the existing household. The first connection offers a blank household or a shared file. A viewer selects the shared file through Google Picker. There is no need to make a new file on another device. Browser-only history stays separate. Export and import allow deliberate replacement after validation. On Android, open the personal tracker in Chrome and choose Add to Home screen.

Only the Drive owner can edit in the tracker. Drive permissions protect the underlying file. Google sessions expire and may require another click. Tokens and the connected profile stay in memory. Close the household on shared devices. Local mode uses a different key from the coursework. The sites share an origin, so keep other sites at that origin trusted.

Connected changes queue automatically. Wait for the saved message before switching devices. Open tabs check every 30 seconds while visible and on return. Use one editing device at a time. Version checks detect earlier saves but cannot guarantee against simultaneous writes between the check and upload. Export any unsaved changes before reloading. A tab closed before upload can lose pending changes. No offline sync is provided.

The first change each UTC day copies the previous file to the private backups folder. Backups accumulate until the owner removes them. Download one and use Import to restore it. Never commit personal profile files. The tracker does not share files automatically.

Run node --test tests/*.test.mjs with jsdom installed for the interface suite. Drive tests simulate responses. Real Google authorization and two-account verification require configured credentials.

## Returning on a personal device

In a regular Firefox tab on Android, check **Remember my Google email on this device** before connecting, or while the household is open. This saves just the Drive account email as a Google login hint in this browser on the kgsucf.github.io origin. Other pages on this origin can also read local storage. Use only on trusted devices. Uncheck to forget it. Choose another account overrides the hint. Closing the household ends the active connection but keeps the preference.

After refreshing, tap Connect Google Drive. Google may still require account selection or authorization. No access token is persisted. Use Reload from Drive to refresh your list without restarting the session. A green confirmation appears above the catalog after a successful cloud save.

## Saving several ratings

Each change updates the pending profile. Save now sends queued edits immediately. While a save is running, later edits wait for that upload to finish. A timestamp appears when the queue is clear. If a reply is lost, the tracker checks the actual file before reporting success.

When Drive reports a different version, the tracker compares the last loaded or saved profile with both sets of changes. Independent show edits, survey answers and preference corrections can be combined. Each show's viewing status and rating travel together. The tracker pauses on incompatible edits to the same item. Export a fresh backup before discarding pending edits. Automatic merging that brings in remote edits clears the old undo history. Version checks cannot guarantee against two devices writing simultaneously.

## Hall of Fame and Firefox shortcuts

Use Hall of Fame on a full rating card for a show you loved. Turn off Compact history mode to see the rating buttons. The Hall of Fame only checkbox works alongside the search and other filters. Hall of Fame and Yes currently count equally toward recommendations. No existing Yes is promoted automatically.

This release reads profile versions 1–5 and writes version 5. Refresh older tabs on each device after confirming pending saves, before editing a version 5 household. Reload from Drive only reloads data.

The Android shortcut now requests normal browser mode for Google sign-in. Remove the old standalone icon and add a fresh shortcut from the tracker page in regular Firefox. Verify that opening the icon and connecting shows the same household before editing.
