// What the web app may import: the cue registry only. The synthesis code (`./dsp`, `./compose`) is for the build script.
export {
  AUDIO_BASE_PATH,
  AUDIO_FORMATS,
  CUES,
  CUE_IDS,
  MUSIC_IDS,
  SFX_IDS,
  cueSources,
  isCueId,
} from './cues';
export type { AudioFormat, CueId, CueSpec, MusicId, SfxId } from './cues';
