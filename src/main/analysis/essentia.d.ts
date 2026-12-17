// The parts of essentia.js (0.1.3, untyped at its entry point) that analysis uses.
declare module 'essentia.js' {
  /** A vector living in WASM memory; call delete() when done with it. */
  export interface VectorFloat {
    size(): number
    delete(): void
  }

  export class Essentia {
    constructor(wasm: unknown)
    arrayToVector(array: Float32Array): VectorFloat
    vectorToArray(vector: VectorFloat): Float32Array
    RhythmExtractor2013(
      signal: VectorFloat,
      maxTempo?: number,
      method?: 'multifeature' | 'degara',
      minTempo?: number
    ): {
      bpm: number
      confidence: number
      ticks: VectorFloat
      estimates: VectorFloat
      bpmIntervals: VectorFloat
    }
    /** One 512-sample frame at 16 kHz to 96 log-mel bands, as musicnn expects. */
    TensorflowInputMusiCNN(frame: VectorFloat): { bands: VectorFloat }
  }

  export const EssentiaWASM: unknown
}
