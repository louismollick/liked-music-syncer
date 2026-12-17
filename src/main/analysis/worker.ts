import { parentPort } from 'node:worker_threads'
import { extractFeatures, UnreadableFile } from './extract'

/** Worker thread entry: measures one file per message (see analyzer.ts). */

export interface AnalyzeRequest {
  ffmpeg: string
  modelsDir: string
  file: string
  durationSeconds: number | null
}

export type AnalyzeResponse =
  | { features: Awaited<ReturnType<typeof extractFeatures>> }
  /** `unreadable`: the file is at fault, not the app. */
  | { error: string; unreadable: boolean }

parentPort?.on('message', (request: AnalyzeRequest) => {
  extractFeatures(request).then(
    (features) =>
      parentPort?.postMessage({ features } satisfies AnalyzeResponse),
    (error: unknown) =>
      parentPort?.postMessage({
        error: error instanceof Error ? error.message : String(error),
        unreadable: error instanceof UnreadableFile,
      } satisfies AnalyzeResponse)
  )
})
