import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { cx } from './format'

/**
 * One app-wide notice line: the newest message replaces the last and clears
 * after a few seconds. A module store, so any code can call `notify`.
 */
type Tone = 'info' | 'error'
interface Notice {
  id: number
  text: string
  tone: Tone
}

const SHOW_MS = 4000
let current: Notice | null = null
let nextId = 0
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

function set(next: Notice | null): void {
  current = next
  for (const listener of listeners) listener()
}

export function notify(text: string, tone: Tone = 'info'): void {
  if (timer) clearTimeout(timer)
  set({ id: ++nextId, text, tone })
  timer = setTimeout(() => set(null), SHOW_MS)
}

/** Electron wraps main-process errors as "Error invoking remote method 'x': Error: …". */
export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message
    .replace(/^Error invoking remote method '[^']*': /, '')
    .replace(/^(\w*Error): /, '')
}

export function notifyError(error: unknown): void {
  notify(errorText(error), 'error')
}

/** Plain text at the bottom of the main area, above drawers and the palette. */
export function NoticeLine() {
  const notice = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current
  )
  return (
    <div
      aria-live="polite"
      className="fixed left-[232px] bottom-0 max-w-[50vw] z-[70] pointer-events-none"
    >
      {notice && (
        <div
          key={notice.id}
          className={cx(
            'bg-black px-6 py-2 text-[13px] fade-in',
            notice.tone === 'error' ? 'text-amber-300' : 'text-white'
          )}
        >
          {notice.text}
        </div>
      )}
    </div>
  )
}

/**
 * Runs an IPC call, catching its error into the notice. `pending` is true
 * while it runs (for a Button spinner), and a repeat run meanwhile is ignored.
 */
export function useAction<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>
): { run: (...args: A) => Promise<R | undefined>; pending: boolean } {
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const run = useCallback(async (...args: A) => {
    if (busy.current) return undefined
    busy.current = true
    setPending(true)
    try {
      return await fnRef.current(...args)
    } catch (error) {
      notifyError(error)
      return undefined
    } finally {
      busy.current = false
      setPending(false)
    }
  }, [])
  return { run, pending }
}
