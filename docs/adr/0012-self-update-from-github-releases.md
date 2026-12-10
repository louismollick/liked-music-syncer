# Update installed apps from a GitHub Release of every master commit

Every push to `master` publishes a GitHub Release, versioned `1.0.<run number>`, with a signed zip, its blockmap and `latest-mac.yml`. The workflow runs the zip's `--smoke-test` first and publishes nothing if it fails, because a build that can't launch could never fetch its own fix. It keeps the last five releases. Versions come from the workflow's run number, so renaming or recreating the workflow would restart them lower and stop updates.

Installed apps use electron-updater with the GitHub provider. They check on launch and hourly and download in the background. A downloaded update installs, and the app relaunches into the new version, once nothing is checking, downloading, tagging or uploading, syncing isn't paused (a pause lives in memory and a relaunch would undo it), and no window is open; the relaunch returns to the menu bar. Quitting installs it too. There is no button and no prompt.

Why: on macOS electron-updater hands the zip to Squirrel.Mac, which only installs an update whose code signature satisfies the running app's designated requirement. That requirement names the signing certificate, so CI signs with the same Apple Development certificate the installed app was signed with (`CSC_LINK`). No Developer ID or notarization is needed: the updater's downloads are never quarantined, so Gatekeeper doesn't assess them.

Only CI release builds turn the updater on, through the build-time flag `MAIN_VITE_AUTO_UPDATE=true`. A build from source is ad-hoc or differently signed, could never install these releases, and must not keep downloading them.

Trade-off: an Apple Development certificate expires after a year. The requirement checks the certificate's name, so a renewed certificate with the same name keeps updates working; any other certificate needs one manual reinstall. A zip downloaded in a browser is quarantined and Gatekeeper blocks it, so the first install uses `gh release download`.
