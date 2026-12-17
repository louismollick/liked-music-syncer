# Measure tempo and mood from the audio, on the Mac

Kashi-Koi wants mixes like Energetic and Chill. The library had no BPM or mood tags, and genres are per artist: a quarter of it is "j-rock", which holds both ballads and the loudest songs. Only the audio says how a song feels.

The app measures each track once, after its download and before its first upload, and writes two standard tags Navidrome already reads: BPM in `tmpo` and one mood in the `MOOD` freeform atom (`energetic` or `chill`).

- Essentia's musicnn models (MSD) as ONNX: one embedding model, then small heads for relaxed, aggressive, happy, sad, party, danceability and valence/arousal. The mood comes from thresholds on their scores (`analysis/moods.ts`). A spot check on known artists found only energy reliable: happy fired on most loud songs and sad on most calm ones, so the only labels are energetic and chill, and a song gets at most one. Darker moods like shoegaze are left to genre.
- Essentia.js computes the mel input and the tempo (RhythmExtractor2013). ONNX Runtime Web runs the models. Both are WASM: no native module to sign or rebuild for Electron, and the same code runs in tests on Linux.
- A 90 second excerpt from the middle of the song. The models were trained on 30 second previews; on four sample songs the excerpt scored within 0.15 of the whole song (most within 0.05), at a third of the work.
- A worker thread, one song at a time in the acquire lane, since WASM blocks for seconds.
- The scores are stored (`tracks.audio_analysis`) and labels derived when tags are written, so tuning a threshold retags without listening again. `ANALYSIS_VERSION` forces a new listen.

Rejected: TensorFlow.js (over five minutes per song on CPU in Node), `onnxruntime-node` (87 MB of native binaries for macOS), the Kashi server (it would need to stream every song from Navidrome and leave files untagged), lyrics moods from an LLM (they describe the words, not the sound).

Trade-offs: the models are CC BY-NC-ND (non-commercial) and essentia.js is AGPL-3.0. Tempo detectors sometimes report half or double the felt tempo. The first run after this change retags and re-uploads every Managed File once.
