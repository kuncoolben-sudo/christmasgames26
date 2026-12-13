import { Howler } from 'howler';
import type { SpeechOptions, SpeechPort } from './audio-manager';

/**
 * Natural voice for the vocabulary: plays a pre-recorded MP3 for each word and falls back to the browser's own voice for
 * any word that has no file (or when a file cannot be played).
 *
 * The files are produced ahead of time by `npm run speech:build` (Azure Speech neural voice, see `docs/DEPLOYMENT.md` §11)
 * and listed in `/speech/manifest.json` as `{ "normalized text": "<file>.mp3" }`. Until they exist the manifest is missing,
 * every word falls back, and the game sounds exactly as it did before. The same recording plays on every computer, at the
 * volume the teacher set.
 */

/** Must match `normalize()` in `scripts/build-speech.mjs`. */
export function normalizeSpeechText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

export type SpeechManifest = Readonly<Record<string, string>>;

/**
 * How much louder than the file the recorded voice is played (6 dB). An audio element cannot go past full volume, so the
 * voice goes through Web Audio: a gain, then a limiter that stops the peaks the gain creates from distorting.
 */
export const RECORDED_VOICE_GAIN = 2;

/**
 * Routes `element` through a gain and a limiter on the game's audio context. Does nothing (the file plays as it is)
 * where there is no running context. Call once per element: an element can be connected only once.
 */
export function amplifyElement(element: HTMLAudioElement): void {
  const context = Howler.ctx as AudioContext | null | undefined;
  if (!context || context.state !== 'running') return;
  try {
    const source = context.createMediaElementSource(element);
    const gain = context.createGain();
    gain.gain.value = RECORDED_VOICE_GAIN;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    source.connect(gain);
    gain.connect(limiter);
    limiter.connect(context.destination);
  } catch {
    // The element stays connected the plain way: quieter, but it still plays.
  }
}

export interface RecordedSpeechDeps {
  /** Reads the manifest; a missing or unreadable one is an empty manifest. */
  loadManifest?: () => Promise<SpeechManifest>;
  createAudio?: () => HTMLAudioElement;
  /** Makes a new element louder (see `amplifyElement`); a test passes its own. */
  amplify?: (element: HTMLAudioElement) => void;
  /** Where the files are served from (ends with `/`). */
  baseUrl?: string;
}

async function fetchManifest(baseUrl: string): Promise<SpeechManifest> {
  try {
    const response = await fetch(`${baseUrl}manifest.json`, { cache: 'no-cache' });
    if (!response.ok) return {};
    const parsed: unknown = await response.json();
    return parsed !== null && typeof parsed === 'object' ? (parsed as SpeechManifest) : {};
  } catch {
    // Not there (the host may answer with the app's own page), or not JSON: no recordings.
    return {};
  }
}

interface QueuedWord {
  text: string;
  options: SpeechOptions;
}

/**
 * Wraps `fallback` (the browser's voice). Words are said one after the other, as with the browser's own queue; a word with
 * a recording is played from its file, any other goes to `fallback`.
 */
export function recordedSpeech(fallback: SpeechPort, deps: RecordedSpeechDeps = {}): SpeechPort {
  const baseUrl = deps.baseUrl ?? `${import.meta.env.BASE_URL}speech/`;
  const createAudio = deps.createAudio ?? (() => new Audio());
  const amplify = deps.amplify ?? amplifyElement;
  let manifest: SpeechManifest | null = null;
  (deps.loadManifest ?? (() => fetchManifest(baseUrl)))().then(
    (loaded) => {
      manifest = loaded;
    },
    () => {
      manifest = {};
    },
  );

  let audio: HTMLAudioElement | null = null;
  let queue: QueuedWord[] = [];
  let busy = false;
  /** Bumped by `cancel`, so what a cut-off word reports afterwards is ignored. */
  let run = 0;

  const playNext = (): void => {
    const token = run;
    const word = queue.shift();
    if (!word) {
      busy = false;
      return;
    }
    busy = true;
    let settled = false;
    const done = (): void => {
      if (settled || token !== run) return;
      settled = true;
      word.options.onEnd?.();
      playNext();
    };
    const viaBrowserVoice = (): void => {
      if (settled || token !== run) return;
      settled = true;
      fallback.speak(word.text, {
        ...word.options,
        onEnd: () => {
          if (token !== run) return;
          word.options.onEnd?.();
          playNext();
        },
      });
    };

    const file = manifest?.[normalizeSpeechText(word.text)];
    if (!file) {
      viaBrowserVoice();
      return;
    }
    if (!audio) {
      audio = createAudio();
      amplify(audio);
    }
    const element = audio;
    element.onended = done;
    element.onerror = viaBrowserVoice;
    element.volume = word.options.volume;
    element.src = `${baseUrl}${file}`;
    element.currentTime = 0;
    element.play().then(() => {
      if (!settled && token === run) word.options.onStart?.();
    }, viaBrowserVoice);
  };

  return {
    speak(text, options) {
      queue.push({ text, options });
      if (!busy) playNext();
    },
    cancel() {
      run += 1;
      queue = [];
      busy = false;
      if (audio) {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
      }
      fallback.cancel();
    },
  };
}

/** The browser's voice with the recordings in front of it, or `null` where the browser has no voice at all. */
export function withRecordedVoice(fallback: SpeechPort | null): SpeechPort | null {
  return fallback ? recordedSpeech(fallback) : null;
}
