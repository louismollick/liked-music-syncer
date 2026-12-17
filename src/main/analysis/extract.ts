import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { Essentia, EssentiaWASM } from 'essentia.js'
import * as ort from 'onnxruntime-web'
import type { AudioFeatures, MoodScores } from './moods'

/**
 * Measures tempo and mood from a 90 second excerpt in the middle of a song.
 * The mood models were trained on 30 second previews, and a longer excerpt
 * scores close to the whole song (within 0.15 on sample songs) for a third of
 * the work.
 *
 * Pipeline: FFmpeg decodes to mono floats; Essentia (WASM) finds the tempo
 * and computes musicnn's mel patches; ONNX Runtime (WASM) runs the musicnn
 * embedding model once and small mood heads on its embeddings.
 *
 * Synchronous WASM work blocks for seconds, so the app runs this in a worker
 * thread (see analyzer.ts).
 */

const run = promisify(execFile)

/** The file itself cannot be measured: FFmpeg cannot decode it, or it is too short. */
export class UnreadableFile extends Error {}

export const EXCERPT_SECONDS = 90
const PATCH_FRAMES = 187
const PATCH_HOP = 93
const MEL_BANDS = 96

/** Head model, and which output column is the positive class (from each model's metadata). */
const HEADS: Record<
  Exclude<keyof MoodScores, 'valence' | 'arousal'>,
  [string, number]
> = {
  relaxed: ['mood_relaxed-msd-musicnn-1', 1],
  aggressive: ['mood_aggressive-msd-musicnn-1', 0],
  happy: ['mood_happy-msd-musicnn-1', 0],
  sad: ['mood_sad-msd-musicnn-1', 1],
  party: ['mood_party-msd-musicnn-1', 1],
  danceable: ['danceability-msd-musicnn-1', 0],
}

interface Models {
  embedding: ort.InferenceSession
  heads: Record<keyof typeof HEADS, ort.InferenceSession>
  /** emomusic: (valence, arousal) per patch. */
  emotion: ort.InferenceSession
}

let essentia: Essentia | null = null
let models: Promise<Models> | null = null

function loadModels(dir: string): Promise<Models> {
  // One WASM thread: the app already runs analysis off the main thread.
  ort.env.wasm.numThreads = 1
  const load = (name: string) =>
    ort.InferenceSession.create(readFileSync(path.join(dir, `${name}.onnx`)))
  models ??= (async () => {
    const heads = {} as Models['heads']
    for (const [key, [name]] of Object.entries(HEADS))
      heads[key as keyof typeof HEADS] = await load(name)
    return {
      embedding: await load('msd-musicnn-1'),
      heads,
      emotion: await load('emomusic-msd-musicnn-2'),
    }
  })()
  return models
}

/** Mono 32-bit float samples of the excerpt at `rate`. */
async function decode(
  ffmpeg: string,
  file: string,
  start: number,
  rate: number
): Promise<Float32Array> {
  const { stdout } = await run(
    ffmpeg,
    [
      '-v',
      'error',
      '-ss',
      String(start),
      '-t',
      String(EXCERPT_SECONDS),
      '-i',
      file,
      '-ac',
      '1',
      '-ar',
      String(rate),
      '-f',
      'f32le',
      '-',
    ],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 }
  ).catch((error: Error & { code?: unknown }) => {
    // Only FFmpeg exiting with an error blames the file; a missing binary does not.
    throw typeof error.code === 'number'
      ? new UnreadableFile(error.message)
      : error
  })
  // Copy into an aligned buffer; Node's Buffer may start at any byte offset.
  return new Float32Array(new Uint8Array(stdout).buffer)
}

function tempo(e: Essentia, samples: Float32Array): number | null {
  const signal = e.arrayToVector(samples)
  try {
    const result = e.RhythmExtractor2013(signal, 208, 'multifeature', 40)
    result.ticks.delete()
    result.estimates.delete()
    result.bpmIntervals.delete()
    return result.bpm > 0 ? Math.round(result.bpm) : null
  } finally {
    signal.delete()
  }
}

/** musicnn input: 187-frame patches of 96 log-mel bands, half overlapping. */
function melPatches(
  e: Essentia,
  samples: Float32Array
): { data: Float32Array; count: number } {
  const frames: Float32Array[] = []
  for (let i = 0; i + 512 <= samples.length; i += 256) {
    const frame = e.arrayToVector(samples.subarray(i, i + 512))
    const { bands } = e.TensorflowInputMusiCNN(frame)
    frames.push(e.vectorToArray(bands))
    bands.delete()
    frame.delete()
  }
  const starts: number[] = []
  for (let i = 0; i + PATCH_FRAMES <= frames.length; i += PATCH_HOP)
    starts.push(i)
  const data = new Float32Array(starts.length * PATCH_FRAMES * MEL_BANDS)
  starts.forEach((start, patch) => {
    for (let f = 0; f < PATCH_FRAMES; f++)
      data.set(frames[start + f], (patch * PATCH_FRAMES + f) * MEL_BANDS)
  })
  return { data, count: starts.length }
}

/** Mean of one column of a [rows, columns] output. */
function columnMean(tensor: ort.Tensor, column: number, columns = 2): number {
  const values = tensor.data as Float32Array
  const rows = values.length / columns
  let sum = 0
  for (let row = 0; row < rows; row++) sum += values[row * columns + column]
  return sum / rows
}

const round = (value: number) => Math.round(value * 1000) / 1000

/**
 * Measures `file`. `durationSeconds` picks the excerpt in the middle of the
 * song; pass null to start at the beginning.
 */
export async function extractFeatures(options: {
  ffmpeg: string
  modelsDir: string
  file: string
  durationSeconds: number | null
}): Promise<AudioFeatures> {
  const start = Math.max(
    0,
    Math.floor(((options.durationSeconds ?? 0) - EXCERPT_SECONDS) / 2)
  )
  essentia ??= new Essentia(EssentiaWASM)
  const bpm = tempo(
    essentia,
    await decode(options.ffmpeg, options.file, start, 44100)
  )
  const mel = melPatches(
    essentia,
    await decode(options.ffmpeg, options.file, start, 16000)
  )
  if (mel.count === 0) throw new UnreadableFile('Too short to analyze')
  const { embedding, heads, emotion } = await loadModels(options.modelsDir)
  const { embeddings } = await embedding.run({
    melspectrogram: new ort.Tensor('float32', mel.data, [
      mel.count,
      PATCH_FRAMES,
      MEL_BANDS,
    ]),
  })
  const scores = {} as MoodScores
  for (const [key, [, column]] of Object.entries(HEADS)) {
    const { activations } = await heads[key as keyof typeof HEADS].run({
      embeddings,
    })
    scores[key as keyof typeof HEADS] = round(columnMean(activations, column))
  }
  const { activations } = await emotion.run({ embeddings })
  scores.valence = round(columnMean(activations, 0))
  scores.arousal = round(columnMean(activations, 1))
  return { bpm, scores }
}
