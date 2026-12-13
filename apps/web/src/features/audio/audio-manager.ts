import { Howl, Howler } from 'howler';
import { CUES, type CueId, type MusicId, type SfxId } from '@reindeer/sound';
import { resolveStore, type KeyValueStore } from '../../lib/storage';
import { CueBank } from './cue-bank';
import { MusicChannel, type MusicChannelOptions } from './music-channel';
import { withRecordedVoice } from './recorded-speech';

/**
 * Audio Manager (Howler.js).
 *
 * The engine: browser autoplay unlock, master mute/volume, the game's sound files (effects, ambience and the music
 * channel — see `@reindeer/sound` for what exists), a synthesized test jingle so the teacher can check the classroom
 * speakers before the game starts, and the spoken vocabulary.
 *
 * Pronunciation: `pronounce()` reads English words aloud with the browser's own voice (Web Speech) — there are no
 * recorded clips yet (docs/ARCHITECTURE.md §9). The voice follows the same unlock, mute and volume as everything else,
 * and the music ducks under it so a word is never buried.
 *
 * Browsers block sound until a user gesture, so `unlock()` must be called from a click/tap handler. Music asked for
 * before that is remembered and starts the moment sound is unlocked.
 */

export interface AudioState {
  /** The audio context is running, i.e. sound can be heard. */
  unlocked: boolean;
  muted: boolean;
  /** Master volume, 0 – 1. */
  volume: number;
  /** The music switch (separate from `muted`, which silences everything): the teacher may want effects without music. */
  musicOn: boolean;
  /** The loop that is the music right now, or `null` (none wanted, sound locked, or music switched off). */
  music: MusicId | null;
  /** How many sound files could not be loaded. 0 in a healthy classroom. */
  loadErrors: number;
}

const PREFS_KEY = 'reindeer.audio.v1';
const DEFAULT_VOLUME = 0.8;

/** One loop changing into another: long enough to be a blend, short enough to follow the screen. */
export const MUSIC_FADE_MS = 1200;
/** The music steps back when a word is spoken … */
const DUCK_FADE_MS = 250;
/** … and returns a little more slowly, so it does not pump. */
const RELEASE_FADE_MS = 700;
/** The music's level while words are spoken, as a share of its normal level (low, so the words stand out in a classroom). */
const SPEECH_DUCK = 0.15;
/** If the browser never says a word has ended (it sometimes does not), the music returns after this long per word. */
const SPEECH_SAFETY_MS_PER_WORD = 4000;
const SPEECH_SAFETY_MS_BASE = 1500;
/** The game is paused: the music is gone, quickly. */
const PAUSE_FADE_MS = 350;

/** C major arpeggio (C5 E5 G5 C6), triangle wave: short, friendly, not shrill on a classroom speaker. */
const JINGLE_NOTES_HZ = [523.25, 659.25, 783.99, 1046.5] as const;
const NOTE_SPACING_S = 0.16;
const NOTE_LENGTH_S = 0.3;

/** Why a word was or was not spoken: `sound-off` covers both "not enabled yet" and "muted". */
export type PronounceResult = 'ok' | 'sound-off' | 'unsupported';

/** The browser's text-to-speech, reduced to what the game needs. A port, so tests can stand in for it. */
export interface SpeechPort {
  speak(text: string, options: SpeechOptions): void;
  /** Stops what is being said and forgets what was queued. */
  cancel(): void;
}

export interface SpeechOptions {
  lang: string;
  volume: number;
  rate: number;
  /** Called when this utterance starts being heard. */
  onStart?: () => void;
  /** Called when this utterance has been spoken, failed or been cut off. */
  onEnd?: () => void;
}

/** The browser's own voice, or `null` where there is none (some embedded browsers, and tests). */
export function browserSpeech(): SpeechPort | null {
  if (typeof window === 'undefined') return null;
  const synth = window.speechSynthesis as SpeechSynthesis | undefined;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return null;
  return {
    speak(text, { lang, volume, rate, onStart, onEnd }) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.volume = volume;
      utterance.rate = rate;
      if (onStart) utterance.onstart = () => onStart();
      if (onEnd) {
        utterance.onend = () => onEnd();
        utterance.onerror = () => onEnd();
      }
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
/**
 * The voice is played louder than the master volume says: a spoken word is thin next to music and effects, and the
 * browser's voice (and a recording) cannot be amplified past full volume. At the default level (0.8) the voice is at full.
 */
const SPEECH_BOOST = 1.5;

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : DEFAULT_VOLUME;
}

/** Timers, replaceable so a test can run time by hand. */
export type AudioManagerOptions = MusicChannelOptions;

export interface CueOptions {
  /** Playback speed (and so pitch): 1 = as recorded. */
  rate?: number;
  /** A share of the cue's normal level, 0 – 1. */
  volume?: number;
}

export class AudioManager {
  private state: AudioState = {
    unlocked: false,
    muted: false,
    volume: DEFAULT_VOLUME,
    musicOn: true,
    music: null,
    loadErrors: 0,
  };
  private readonly listeners = new Set<() => void>();
  private readonly clips = new Map<string, Howl>();
  private watchingContext = false;
  private readonly prefs: KeyValueStore;
  private readonly speech: SpeechPort | null;
  private readonly cues: CueBank;
  private readonly channel: MusicChannel;
  private readonly setTimer: (callback: () => void, milliseconds: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  /** The music the game wants, whether or not it can be heard yet. */
  private wantedMusic: MusicId | null = null;
  /** Reasons the music is turned down, each with the share of its level that remains. */
  private readonly ducks = new Map<string, number>();
  /** Counts `pronounce()` calls, so the end of a word that was cut off is not mistaken for the end of the new ones. */
  private speechRun = 0;
  private speechSafety: unknown = null;
  /** Told which word is being said (`null` between words and at the end), by the latest `pronounce()`. */
  private wordListener: ((word: string | null) => void) | null = null;

  constructor(
    prefs: KeyValueStore = resolveStore(() => window.localStorage),
    speech: SpeechPort | null = withRecordedVoice(browserSpeech()),
    options: AudioManagerOptions = {},
  ) {
    this.prefs = prefs;
    this.speech = speech;
    this.setTimer = options.setTimer ?? ((callback, ms) => globalThis.setTimeout(callback, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => globalThis.clearTimeout(handle as number));
    this.cues = new CueBank((id) => this.cueFailed(id));
    this.channel = new MusicChannel((id) => this.cues.howl(id), options);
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
    // Howler would suspend the context after half a minute without a sound, and a suspended context looks exactly like
    // a browser that blocked us: the lesson would go quiet. A projector PC left running costs nothing to keep awake.
    Howler.autoSuspend = false;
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
    if (running) {
      this.cues.warmUp();
      this.syncMusic();
    }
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

  /**
   * Plays one of the game's effects. A looping ambience keeps going until `stopCue`. Returns `false` if nothing could be
   * started (sound locked or muted) — the game never waits for a sound.
   */
  playCue(id: SfxId, { rate = 1, volume = 1 }: CueOptions = {}): boolean {
    if (!this.state.unlocked || this.state.muted) return false;
    const spec = CUES[id];
    const level = spec.gain * clamp01(volume);
    const howl = this.cues.howl(id);
    if (spec.loop) {
      if (howl.playing()) return true;
      howl.volume(level);
      howl.play();
      return true;
    }
    const soundId = howl.play();
    if (volume !== 1) howl.volume(level, soundId);
    if (rate !== 1) howl.rate(rate, soundId);
    return true;
  }

  /** Stops an effect or ambience, fading it out over `fadeMs` if asked. */
  stopCue(id: CueId, fadeMs = 0): void {
    const howl = this.cues.howl(id);
    if (!howl.playing()) return;
    if (fadeMs <= 0) {
      howl.stop();
      return;
    }
    howl.fade(howl.volume(), 0, fadeMs);
    this.setTimer(() => howl.stop(), fadeMs + 60);
  }

  /**
   * Makes `id` the music (`null` = silence), blending from whatever plays. The same loop asked for again changes
   * nothing. If sound is not unlocked yet the choice is remembered and the music starts the moment it is.
   */
  startMusic(id: MusicId | null, { fadeMs = MUSIC_FADE_MS }: { fadeMs?: number } = {}): void {
    this.wantedMusic = id;
    this.syncMusic(fadeMs);
  }

  /** The music switch: off stops the music (effects and speech carry on); on brings back the one that is wanted. */
  setMusicOn(musicOn: boolean): void {
    this.patch({ musicOn });
    this.savePrefs();
    this.syncMusic();
  }

  /** The lesson is paused: the music goes quiet, and returns when it resumes. */
  setPaused(paused: boolean): void {
    if (paused) this.duck('paused', 0, PAUSE_FADE_MS);
    else this.unduck('paused', PAUSE_FADE_MS);
  }

  /** Cues whose file could not be loaded (the sound-check page lists them). */
  get failedCues(): readonly CueId[] {
    return this.cues.failedCues;
  }

  /** Can this browser read words aloud at all? */
  get canSpeak(): boolean {
    return this.speech !== null;
  }

  /**
   * Reads the words aloud, one after the other, in the classroom speakers' volume. Whatever was being said is cut off
   * first, so pressing a button twice (or moving to the next question) never piles words up.
   */
  pronounce(
    words: readonly string[],
    options: { lang?: string; onWord?: (word: string | null) => void } = {},
  ): PronounceResult {
    if (!this.speech) return 'unsupported';
    if (!this.state.unlocked || this.state.muted) return 'sound-off';
    this.speech.cancel();
    this.endSpeech();
    const run = this.speechRun;
    this.wordListener = options.onWord ?? null;
    const spoken = words.filter((word) => word.trim() !== '');
    let pending = spoken.length;
    for (const word of spoken) {
      this.speech.speak(word, {
        lang: options.lang ?? DEFAULT_SPEECH_LANG,
        volume: clamp01(this.state.volume * SPEECH_BOOST),
        rate: SPEECH_RATE,
        onStart: () => {
          if (run === this.speechRun) this.wordListener?.(word);
        },
        onEnd: () => {
          // The end of a word that was cut off belongs to an earlier run and says nothing about this one.
          if (run !== this.speechRun) return;
          this.wordListener?.(null);
          pending -= 1;
          if (pending <= 0) this.endSpeech();
        },
      });
    }
    if (pending > 0) {
      this.duck('speech', SPEECH_DUCK, DUCK_FADE_MS);
      this.speechSafety = this.setTimer(
        () => {
          if (run === this.speechRun) this.endSpeech();
        },
        SPEECH_SAFETY_MS_BASE + pending * SPEECH_SAFETY_MS_PER_WORD,
      );
    }
    return 'ok';
  }

  /** Stops the voice (the words on the screen have changed, or the screen is going away). */
  cancelSpeech(): void {
    this.speech?.cancel();
    this.endSpeech();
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
    this.wantedMusic = null;
    this.channel.stop(0);
    this.patch({ music: null });
    this.cancelSpeech();
  }

  /** Frees every clip (e.g. when leaving the game screen). */
  dispose(): void {
    for (const clip of this.clips.values()) clip.unload();
    this.clips.clear();
    this.channel.dispose();
    this.cues.dispose();
    this.wantedMusic = null;
    this.ducks.clear();
    this.patch({ music: null });
  }

  // ---------------------------------------------------------------------------------------------------------------

  /** iOS suspends the context on phone calls / app switches: keep `unlocked` honest. */
  private watchContext(ctx: AudioContext): void {
    if (this.watchingContext) return;
    this.watchingContext = true;
    ctx.addEventListener('statechange', () => {
      this.patch({ unlocked: ctx.state === 'running' });
      this.syncMusic();
    });
  }

  /** Brings the music channel in line with what is wanted, what is allowed and what can be heard. */
  private syncMusic(fadeMs: number = MUSIC_FADE_MS): void {
    const id = this.wantedMusic;
    if (id !== null && this.state.unlocked && this.state.musicOn) {
      this.channel.start(id, this.musicLevel(id), fadeMs);
    } else {
      this.channel.stop(fadeMs);
    }
    this.patch({ music: this.channel.current });
  }

  /** The music's volume: its place in the mix, turned down by whatever is ducking it (the weakest reason wins). */
  private musicLevel(id: MusicId): number {
    let share = 1;
    for (const remaining of this.ducks.values()) share = Math.min(share, remaining);
    return CUES[id].gain * share;
  }

  private duck(reason: string, share: number, fadeMs: number): void {
    this.ducks.set(reason, share);
    this.easeMusic(fadeMs);
  }

  private unduck(reason: string, fadeMs: number): void {
    if (this.ducks.delete(reason)) this.easeMusic(fadeMs);
  }

  private easeMusic(fadeMs: number): void {
    const id = this.channel.current;
    if (id !== null) this.channel.setLevel(this.musicLevel(id), fadeMs);
  }

  /** Whatever was being said is over (or cut off): later ends of that run no longer count, and the music comes back. */
  private endSpeech(): void {
    this.speechRun += 1;
    this.wordListener?.(null);
    this.wordListener = null;
    if (this.speechSafety !== null) {
      this.clearTimer(this.speechSafety);
      this.speechSafety = null;
    }
    this.unduck('speech', RELEASE_FADE_MS);
  }

  private cueFailed(id: CueId): void {
    console.warn(`Sound "${id}" could not be loaded; the game goes on without it.`);
    this.patch({ loadErrors: this.state.loadErrors + 1 });
  }

  private patch(partial: Partial<AudioState>): void {
    const next = { ...this.state, ...partial };
    const changed = (Object.keys(next) as (keyof AudioState)[]).some(
      (key) => next[key] !== this.state[key],
    );
    if (!changed) return;
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }

  private loadPrefs(): Partial<AudioState> {
    try {
      const raw = this.prefs.getItem(PREFS_KEY);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) return {};
      const { muted, volume, musicOn } = parsed as {
        muted?: unknown;
        volume?: unknown;
        musicOn?: unknown;
      };
      return {
        ...(typeof muted === 'boolean' ? { muted } : {}),
        ...(typeof volume === 'number' ? { volume: clamp01(volume) } : {}),
        ...(typeof musicOn === 'boolean' ? { musicOn } : {}),
      };
    } catch {
      return {};
    }
  }

  private savePrefs(): void {
    try {
      this.prefs.setItem(
        PREFS_KEY,
        JSON.stringify({
          muted: this.state.muted,
          volume: this.state.volume,
          musicOn: this.state.musicOn,
        }),
      );
    } catch {
      // Preferences are a convenience; never let storage problems break audio.
    }
  }
}

export const audioManager = new AudioManager();
