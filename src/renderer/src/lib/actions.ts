import { useCallback } from 'react'
import type { QueuedWork } from '../../../shared/ipc'
import { invoke } from './api'
import { useActivity, useAppState } from './app-state'
import { plural } from './format'
import { notify, notifyError, useAction } from './notice'

/**
 * Actions used from more than one place, so each gives the same feedback
 * wherever it is clicked.
 */

/**
 * Sign-in for one service. The call settles when its window closes, however
 * it closes, so the button waits (disabled) until then.
 */
export function useSignIn(channel: 'session:signIn' | 'spotify:signIn') {
  const action = useAction(() => invoke(channel))
  return { pending: action.pending, onClick: () => void action.run() }
}

/**
 * Sets the library folder, typed or chosen in a dialog. One save at a time;
 * the field is disabled meanwhile, so a typed path is never silently dropped.
 */
export function useLibraryFolder() {
  const { updateSettings } = useAppState()
  const save = useAction(async (typed?: string) => {
    const folder = typed ?? (await invoke('settings:chooseFolder'))
    if (folder) await updateSettings({ libraryFolder: folder })
  })
  return {
    pending: save.pending,
    commit: (folder: string) => void save.run(folder),
    choose: () => void save.run(),
  }
}

/** Checks liked songs now. Paused, the main process skips the check, so say so. */
export function useCheckNow(): () => void {
  const paused = Boolean(useActivity()?.paused)
  return useCallback(() => {
    if (paused) {
      notify('Syncing is paused')
      return
    }
    invoke('activity:check').then(
      () => notify('Checking liked songs'),
      notifyError
    )
  }, [paused])
}

/** Rewrite restores the app's version of an edited file; it can take a moment. */
export function useRewrite() {
  return useAction((trackId: string) => invoke('activity:rewrite', trackId))
}

/** Releases an edited file after the user confirms. */
export function useStopManaging(): (trackId: string, title: string) => void {
  return (trackId, title) => {
    if (
      !window.confirm(
        `Stop managing "${title}"? The file stays in your folder, but the app no longer updates or re-downloads it.`
      )
    )
      return
    invoke('activity:stopManaging', trackId).then(
      () => notify(`Stopped managing "${title}"`),
      notifyError
    )
  }
}

/**
 * Acknowledges work a manual action queued, never claiming it is done:
 * "Queued lyrics recheck for 36 songs after 4 pending · Paused".
 */
export function useAcknowledge(): (
  work: QueuedWork | undefined,
  text: { queued: string; none: string; checking?: string }
) => void {
  const paused = Boolean(useActivity()?.paused)
  return useCallback(
    (work, text) => {
      if (!work) return
      if (work.songs === 0) {
        notify(work.checking && text.checking ? text.checking : text.none)
        return
      }
      notify(
        `Queued ${text.queued} for ${plural(work.songs, 'song')}${
          work.ahead ? ` after ${work.ahead} pending` : ''
        }${paused ? ' · Paused' : ''}`
      )
    },
    [paused]
  )
}
