import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, autoUpdater as squirrel } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { ActivityView } from '../shared/ipc'
import { needsAwake } from './background-model'

/**
 * Keeps release builds current with the latest GitHub Release (ADR 0012).
 * Checks on launch and hourly, downloads silently, and installs while nothing
 * is syncing and no window is open, relaunching into the new version. A
 * downloaded update also installs on a normal quit.
 *
 * Only CI release builds turn this on: Squirrel.Mac installs an update only
 * when its signature matches the running app's, which builds from source
 * never do.
 */

const enabled = import.meta.env.MAIN_VITE_AUTO_UPDATE === 'true'
const CHECK_INTERVAL_MS = 60 * 60_000
const IDLE_POLL_MS = 60_000

// Holds the version an update relaunch is about to start, so that launch
// returns to the menu bar instead of opening the window.
const relaunchFile = () => path.join(app.getPath('userData'), 'update-relaunch')

/** True on the first launch after the updater relaunched into this version. */
export function relaunchedByUpdate(): boolean {
  if (!enabled) return false
  try {
    const version = readFileSync(relaunchFile(), 'utf8')
    rmSync(relaunchFile(), { force: true })
    return version === app.getVersion()
  } catch {
    return false
  }
}

/**
 * Nothing is checking, downloading, tagging or uploading, or about to, and
 * syncing isn't paused: a pause lives in memory and a relaunch would undo it.
 */
function idle(view: ActivityView): boolean {
  return (
    !view.paused &&
    !view.checking &&
    view.current === null &&
    view.uploading.length === 0 &&
    !needsAwake(view)
  )
}

export function startUpdater(activity: () => ActivityView): void {
  if (!enabled) return
  autoUpdater.logger = {
    info: (message) => console.log('[updater]', message),
    warn: (message) => console.warn('[updater]', message),
    error: (message) => console.error('[updater]', message),
  }

  // The logger already reports failed checks and downloads.
  const check = () =>
    void autoUpdater
      .checkForUpdates()
      .then((result) => result?.downloadPromise)
      .catch(() => undefined)
  check()
  setInterval(check, CHECK_INTERVAL_MS)

  // electron-updater reports a download before Squirrel.Mac has staged it, and
  // quitAndInstall before staging would quit whenever staging ends, idle or
  // not. So wait for Squirrel's own event before looking for an idle moment.
  // Every hourly check stages the download again, so `staged` drops meanwhile.
  let downloaded: string | null = null
  let staged = false
  let waiting: NodeJS.Timeout | null = null
  autoUpdater.on('update-downloaded', ({ version }) => {
    downloaded = version
    staged = false
  })
  const stopWaiting = () => {
    if (waiting) clearInterval(waiting)
    waiting = null
  }
  // A normal quit installs the staged update by itself.
  app.on('before-quit', stopWaiting)
  squirrel.on('update-downloaded', () => {
    staged = true
    if (waiting) return
    waiting = setInterval(() => {
      // Closing a window destroys it, so any window means one is open, even
      // if minimized or hidden behind another app.
      const windowOpen = BrowserWindow.getAllWindows().length > 0
      if (!staged || !downloaded || windowOpen || !idle(activity())) return
      stopWaiting()
      console.log('[updater] installing', downloaded)
      writeFileSync(relaunchFile(), downloaded)
      autoUpdater.quitAndInstall()
    }, IDLE_POLL_MS)
  })
}
