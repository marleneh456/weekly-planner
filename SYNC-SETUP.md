# Weekly Planner — Device Synchronization and Storage Manager

## Before updating
- On both devices open the existing Weekly Planner, use Backup, and keep each JSON file privately. Do not clear browser/site data.
- Extract this ZIP. Copy the contents of the weekly-planner folder into your existing public GitHub Pages website repository. Replace matching files and include all new JavaScript and CSS files and the assets folder. Do not replace or delete your local .git folder.
- Commit and push, wait for Pages to deploy, and refresh the same website URL on both devices. Use one tab per device. Your existing planner data stays in its existing browser storage at the same URL.

## Private data repository (free)
1. Visit https://github.com/new.
2. Choose your personal GitHub account as Owner.
3. Repository name: weekly-planner-data.
4. Set visibility to Private, turn Add README on, and create it.
5. Do not enable GitHub Pages on this repository or upload website code here. Your original website repository remains public. The planner will create its own data files.

## Create a fine-grained token
1. Visit https://github.com/settings/personal-access-tokens/new (sign in first).
2. Token name: Weekly Planner Sync. Choose an expiration (90 days is a practical example).
3. Resource owner: your personal GitHub account.
4. Repository access: Only select repositories. Select weekly-planner-data only.
5. Under repository permissions, set Contents to Read and write. Metadata read-only is automatically included. No other permissions are needed.
6. Generate token, copy it, and keep it in a secure password manager. Do not paste it into source code, a commit, or a chat. If lost or exposed, revoke it and generate a replacement.

## Connect the laptop and phone
1. On the device with the most complete data, open Device Sync. Enter your actual GitHub username/weekly-planner-data and paste the fine-grained token. Click Connect.
2. Click Upload This Device and confirm only after backing up both devices. Wait for Synced to GitHub or Up to date. Upload replaces the cloud copy.
3. Open the same updated website on the other device, use the same repository and token, click Connect, then Download GitHub Copy. Confirm only after backing up its unique data. Wait for Synced from GitHub or Up to date and verify the days.
4. Leave Automatic sync enabled. It checks about every 15 seconds while the site is open and connected, plus when returning online/visible. Offline changes remain saved locally. The token is held in memory, so reconnect after reloading or reopening the app.
5. If both copies were independently edited, the app asks which one to keep. They are not automatically merged. Back up both before resolving. Do not upload an older device over your current copy.

## Storage Manager
Refresh usage shows populated weeks, image/drawing counts, serialized planner size, and the browser's storage estimate. Protect storage asks the browser to retain site data, but the browser may decline. Retry local save and Download Local Backup are available. Both the previous Backup menu and Device Sync use compatible Weekly Planner JSON backups. Restoring a backup stops automatic sync until you explicitly choose an upload or download. Backup files and private repository history may contain personal information. Older Git commits/chunks may retain previous data.

The cloud version stores content-addressed day records in verified chunks and uploads only changed parts; a small manifest references them. The local storage uses the planner's original IndexedDB record rather than the notepad's separate sheet-record database. Sync requires a trusted HTTPS browser context, network access and an unexpired token. Large image collections may run into browser or GitHub limits. Data is private by repository access control, not end-to-end encrypted. No token is included in this ZIP.

GitHub documentation:
https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site

## Verification
JavaScript syntax and ZIP integrity checked. Simulated two-device GitHub API tests passed first upload, phone download, changed-day-only upload, conflict detection, local backup restoration, rejection of corrupted downloads and local-write failures, public-repository rejection, and token non-persistence. Live GitHub authentication, deployment, and physical iPhone storage behavior were not tested. No repository was created or changed by this update.
