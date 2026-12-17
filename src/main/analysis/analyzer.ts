import { Worker } from 'node:worker_threads'
import type { AudioFeatures } from './moods'
import type { AnalyzeRequest, AnalyzeResponse } from './worker'

/** Measures a file's tempo and mood. The reconciler's analyze step uses it. */
export interface AudioAnalyzer {
  analyze(
    file: string,
    durationSeconds: number | null,
    signal?: AbortSignal
  ): Promise<AudioFeatures>
  /** Stops the worker thread, if one is running. */
  dispose(): void
}

/**
 * The file could not be measured (unreadable, too short). Worth storing, unlike
 * a crashed worker or an abort, which say nothing about the file.
 */
export class AnalysisFailed extends Error {}

/** An idle worker exits after this long, returning its WASM memory. */
const IDLE_MS = 60_000

/**
 * Runs analysis in one worker thread so the seconds of synchronous WASM work
 * never block the main process. One file at a time: the acquire lane runs one
 * track at a time. `workerPath` is the built worker.ts (electron-vite
 * `?modulePath`).
 */
export function createAudioAnalyzer(options: {
  ffmpeg: string
  modelsDir: string
  workerPath: string
}): AudioAnalyzer {
  let worker: Worker | null = null
  let idle: NodeJS.Timeout | null = null

  const stop = () => {
    if (idle) clearTimeout(idle)
    idle = null
    void worker?.terminate()
    worker = null
  }

  const start = () => {
    const created = new Worker(options.workerPath)
    // Always listening, so a worker that fails between files cannot crash the app.
    const forget = () => {
      if (worker === created) worker = null
    }
    created.on('error', forget)
    created.on('exit', forget)
    return created
  }

  const measure = (
    request: AnalyzeRequest,
    signal?: AbortSignal
  ): Promise<AudioFeatures> =>
    new Promise((resolve, reject) => {
      signal?.throwIfAborted()
      if (idle) clearTimeout(idle)
      worker ??= start()
      const current = worker
      const finish = () => {
        current.off('message', onMessage)
        current.off('error', onError)
        current.off('exit', onExit)
        signal?.removeEventListener('abort', onAbort)
        idle = setTimeout(stop, IDLE_MS)
      }
      const onMessage = (response: AnalyzeResponse) => {
        finish()
        if ('error' in response) {
          // The next file gets a fresh worker, whatever state this one is in.
          stop()
          reject(
            response.unreadable
              ? new AnalysisFailed(response.error)
              : new Error(response.error)
          )
        } else resolve(response.features)
      }
      const onError = (error: Error) => {
        finish()
        worker = null
        reject(error)
      }
      const onExit = () => {
        finish()
        worker = null
        reject(new Error('Audio analysis stopped'))
      }
      // An aborted analysis cannot be interrupted inside WASM; drop the worker.
      const onAbort = () => {
        finish()
        stop()
        reject(signal?.reason)
      }
      current.on('message', onMessage)
      current.on('error', onError)
      current.on('exit', onExit)
      signal?.addEventListener('abort', onAbort, { once: true })
      current.postMessage(request)
    })

  return {
    analyze(file, durationSeconds, signal) {
      const request: AnalyzeRequest = {
        ffmpeg: options.ffmpeg,
        modelsDir: options.modelsDir,
        file,
        durationSeconds,
      }
      return measure(request, signal)
    },
    dispose: stop,
  }
}
