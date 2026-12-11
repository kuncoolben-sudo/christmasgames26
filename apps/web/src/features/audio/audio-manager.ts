import { Howl, Howler } from 'howler';
import { resolveStore, type KeyValueStore } from '../../lib/storage';

/**
 * Audio Manager (Howler.js).
 *
 * The engine: browser autoplay unlock, master mute/volume, a clip registry for the effect, music and recorded
 * pronunciation files that arrive in Phase 5, and a synthesized test jingle so the teacher can check the classroom
 * speakers before the game starts.
 *
 * Pronunciation (Phase 3): until recorded clips exist, `pronounce()` reads English words aloud with the browser's own
 * voice (Web Speech). It follows the same unlock, mute and volume as everything else. Phase 5 replaces the voice with
 * recorded clips behind the same method (docs/ARCHITECTURE.md §9).
 *
 * Browsers block sound until a user gesture, so `unlock()` must be called from a click/tap handler.
 */

export interface AudioState {
  /** The audio context is running, i.e. sound can be heard. */
  unlocked: boolean;
  muted: boolean;
  /** Master volume, 0 – 1. */
  volume: number;
}

const PREFS_KEY = 'reindeer.audio.v1';
const DEFAULT_VOLUME = 0.8;

/** C major arpeggio (C5 E5 G5 C6), triangle wave: short, friendly, not shrill on a classroom speaker. */
const JINGLE_NOTES_HZ = [523.25, 659.25, 783.99, 1046.5] as const;
const NOTE_SPACING_S = 0.16;
const NOTE_LENGTH_S = 0.3;

/** Why a word was or was not spoken: `sound-off` covers both "not enabled yet" and "muted". */
export type PronounceResult = 'ok' | 'sound-off' | 'unsupported';

/** The browser's text-to-speech, reduced to what the game needs. A port, so tests can stand in for it. */
export interface SpeechPort {
  speak(text: string, options: { lang: string; volume: number; rate: number }): void;
  /** Stops what is being said and forgets what was queued. */
  cancel(): void;
}

/** The browser's own voice, or `null` where there is none (some embedded browsers, and tests). */
export function browserSpeech(): SpeechPort | null {
  if (typeof window === 'undefined') return null;
  const synth = window.speechSynthesis as SpeechSynthesis | undefined;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return null;
  return {
    speak(text, { lang, volume, rate }) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.volume = volume;
      utterance.rate = rate;
      synth.speak(utterance);
    },
    cancel() {
      synth.cancel();
    },
  };
}

/** A little slower than conversation: the words are for learners. */
const SPEECH_RATE = 0.85;
const DEFAULT_SPEECH_LANG = 'en-US';

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : DEFAULT_VOLUME;
}

export class AudioManager {
  private state: AudioState = { unlocked: false, muted: false, volume: DEFAULT_VOLUME };
  private readonly listeners = new Set<() => void>();
  private readonly clips = new Map<string, Howl>();
  private watchingContext = false;
  private readonly prefs: KeyValueStore;
  private readonly speech: SpeechPort | null;

  constructor(
    prefs: KeyValueStore = resolveStore(() => window.localStorage),
    speech: SpeechPort | null = browserSpeech(),
  ) {
    this.prefs = prefs;
    this.speech = speech;
    const saved = this.loadPrefs();
    this.state = { ...this.state, ...saved };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): AudioState => this.state;

  /**
   * Resumes the audio context. Call from a user gesture. Resolves with whether sound can now be heard
   * (`false` if the browser still refuses, or has no Web Audio at all).
   */
  async unlock(): Promise<boolean> {
    // Reading volume/mute makes Howler create its audio context if it has not yet.
    Howler.volume(this.state.volume);
    Howler.mute(this.state.muted);
    const ctx: AudioContext | undefined = Howler.ctx;
    if (!ctx) return false;
    this.watchContext(ctx);
    try {
      if (ctx.state !== 'running') await ctx.resume();
    } catch {
      return false;
    }
    const running = ctx.state === 'running';
    this.patch({ unlocked: running });
    return running;
  }

  setMuted(muted: boolean): void {
    Howler.mute(muted);
    // Howler's master mute does not reach the browser's voice: silence it by hand.
    if (muted) this.speech?.cancel();
    this.patch({ muted });
    this.savePrefs();
  }

  setVolume(volume: number): void {
    const next = clamp01(volume);
    Howler.volume(next);
    this.patch({ volume: next });
    this.savePrefs();
  }

  /** Plays the synthesized test jingle. Returns `false` if nothing could be played (locked, muted, no Web Audio). */
  playTestTone(): boolean {
    const ctx: AudioContext | undefined = Howler.ctx;
    const master: GainNode | undefined = Howler.masterGain;
    if (!ctx || !master || ctx.state !== 'running' || this.state.muted) return false;

    const start = ctx.currentTime + 0.02;
    JINGLE_NOTES_HZ.forEach((frequency, index) => {
      const at = start + index * NOTE_SPACING_S;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.5, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_LENGTH_S);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(at);
      oscillator.stop(at + NOTE_LENGTH_S + 0.02);
    });
    return true;
  }

  /** Can this browser read words aloud at all? */
  get canSpeak(): boolean {
    return this.speech !== null;
  }

  /**
   * Reads the words aloud, one after the other, in the classroom speakers' volume. Whatever was being said is cut off
   * first, so pressing a button twice (or moving to the next question) never piles words up.
   */
  pronounce(words: readonly string[], options: { lang?: string } = {}): PronounceResult {
    if (!this.speech) return 'unsupported';
    if (!this.state.unlocked || this.state.muted) return 'sound-off';
    this.speech.cancel();
    for (const word of words) {
      if (word.trim() === '') continue;
      this.speech.speak(word, {
        lang: options.lang ?? DEFAULT_SPEECH_LANG,
        volume: this.state.volume,
        rate: SPEECH_RATE,
      });
    }
    return 'ok';
  }

  /** Stops the voice (the words on the screen have changed, or the screen is going away). */
  cancelSpeech(): void {
    this.speech?.cancel();
  }

  /** Registers a clip (pronunciation, effect, music). Several sources = format fallbacks. Idempotent per id. */
  registerClip(id: string, sources: readonly string[]): void {
    if (this.clips.has(id)) return;
    this.clips.set(id, new Howl({ src: [...sources], preload: true }));
  }

  /** Plays a registered clip. Returns `false` if it is unknown, or sound is locked or muted. */
  play(id: string): boolean {
    const clip = this.clips.get(id);
    if (!clip || !this.state.unlocked || this.state.muted) return false;
    clip.play();
    return true;
  }

  stopAll(): void {
    for (const clip of this.clips.values()) clip.stop();
    this.speech?.cancel();
  }

  /** Frees every clip (e.g. when leaving the game screen). */
  dispose(): void {
    for (const clip of this.clips.values()) clip.unload();
    this.clips.clear();
  }

  // ---------------------------------------------------------------------------------------------------------------

  /** iOS suspends the context on phone calls / app switches: keep `unlocked` honest. */
  private watchContext(ctx: AudioContext): void {
    if (this.watchingContext) return;
    this.watchingContext = true;
    ctx.addEventListener('statechange', () => {
      this.patch({ unlocked: ctx.state === 'running' });
    });
  }

  private patch(partial: Partial<AudioState>): void {
    const next = { ...this.state, ...partial };
    if (
      next.unlocked === this.state.unlocked &&
      next.muted === this.state.muted &&
      next.volume === this.state.volume
    ) {
      return;
    }
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }

  private loadPrefs(): Partial<AudioState> {
    try {
      const raw = this.prefs.getItem(PREFS_KEY);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) return {};
      const { muted, volume } = parsed as { muted?: unknown; volume?: unknown };
      return {
        ...(typeof muted === 'boolean' ? { muted } : {}),
        ...(typeof volume === 'number' ? { volume: clamp01(volume) } : {}),
      };
    } catch {
      return {};
    }
  }

  private savePrefs(): void {
    try {
      this.prefs.setItem(
        PREFS_KEY,
        JSON.stringify({ muted: this.state.muted, volume: this.state.volume }),
      );
    } catch {
      // Preferences are a convenience; never let storage problems break audio.
    }
  }
}

export const audioManager = new AudioManager();
