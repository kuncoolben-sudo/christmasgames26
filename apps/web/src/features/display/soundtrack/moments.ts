import type { DisplayView, Phase } from '@reindeer/shared';
import type { SfxId } from '@reindeer/sound';
import type { BattlePlan } from '../../scene3d/boss/battle';
import { buildLanes } from '../../scene3d/race/lanes';
import { RUN_LEAD_SECONDS, runEndsAt } from '../../scene3d/race/run-timeline';

/** One sound to play because something just happened on the screen. */
export interface SoundMoment {
  cue: SfxId;
  /** Milliseconds after the change that caused it (0 = now). */
  delayMs: number;
  /** Playback speed: below 1 is lower, above 1 is higher. */
  rate?: number;
  /** A share of the cue's normal level. */
  volume?: number;
}

/** Answers that arrive together tick one after another, a little apart, so they read as a run and not as one blur. */
const TICK_SPACING_MS = 90;
/** More than this many ticks for one update is a blur whatever the spacing; the rest are dropped. */
const MAX_TICKS_PER_UPDATE = 4;
/** The first tick is as low as the last is high: team by team the pitch climbs. */
const TICK_RATE_LOW = 0.92;
const TICK_RATE_STEP = 0.045;

const RACE_PHASES: readonly Phase[] = ['emoji_race', 'picture_race', 'boss_result'];

/** The pitch of the n-th answer tick (0 = the first team to answer). */
export function tickRate(position: number): number {
  return Number((TICK_RATE_LOW + TICK_RATE_STEP * Math.max(0, position)).toFixed(3));
}

function raceMoments(view: DisplayView): SoundMoment[] {
  const runs = buildLanes(view).map((lane) => ({ from: lane.from, to: lane.to, lane: lane.lane }));
  const moments: SoundMoment[] = [
    // The starting call comes just before the first reindeer sets off.
    { cue: 'sfx-race-start', delayMs: Math.max(0, RUN_LEAD_SECONDS * 1000 - 300) },
  ];
  const ends = runEndsAt(runs);
  // Nobody moved (nobody had a right answer): there is nothing to arrive.
  if (ends > 0) moments.push({ cue: 'sfx-race-finish', delayMs: Math.round(ends * 1000) });
  return moments;
}

function phaseMoments(view: DisplayView): SoundMoment[] {
  const { phase } = view.flow;
  if (phase === 'boss_intro') return [{ cue: 'sfx-boss-sting', delayMs: 0 }];
  if (RACE_PHASES.includes(phase)) return raceMoments(view);
  if (phase === 'podium') {
    return [
      { cue: 'sfx-victory', delayMs: 0 },
      { cue: 'sfx-confetti', delayMs: 1100 },
      { cue: 'sfx-confetti', delayMs: 2700, volume: 0.7 },
    ];
  }
  return [];
}

function questionMoments(
  previous: DisplayView,
  next: DisplayView,
  phaseChanged: boolean,
): SoundMoment[] {
  const after = next.flow.question;
  if (!after) return [];
  const before = previous.flow.question;
  const sameQuestion =
    !phaseChanged &&
    before !== null &&
    before.activity === after.activity &&
    before.index === after.index;

  // A question that has just come on the screen.
  if (!sameQuestion) {
    return after.status === 'presenting' ? [{ cue: 'sfx-question', delayMs: 0 }] : [];
  }

  const moments: SoundMoment[] = [];
  if (before.status !== after.status) {
    if (after.status === 'closed') moments.push({ cue: 'sfx-lock', delayMs: 0 });
    if (after.status === 'revealed') moments.push({ cue: 'sfx-reveal', delayMs: 0 });
  }

  // Teams whose answer has just arrived (a reopened team answering after the question closed counts too).
  const answeredBefore = new Set(previous.activeQuestion?.answeredTeamIds ?? []);
  const answeredNow = next.activeQuestion?.answeredTeamIds ?? [];
  const arrived = answeredNow
    .map((teamId, position) => ({ teamId, position }))
    .filter(({ teamId }) => !answeredBefore.has(teamId))
    .slice(0, MAX_TICKS_PER_UPDATE);
  arrived.forEach(({ position }, order) => {
    moments.push({
      cue: 'sfx-answer-in',
      delayMs: order * TICK_SPACING_MS,
      rate: tickRate(position),
    });
  });
  return moments;
}

/**
 * The sounds that go with a change on the projector, from the view before to the view after.
 *
 * Only a change that is SEEN produces sounds: the first view, a view of a different game, and a view that merely
 * repeats the last one have none (opening the screen in the middle of a reveal does not replay the reveal). Music is
 * not decided here — see `musicForPhase`.
 */
export function momentsBetween(previous: DisplayView | null, next: DisplayView): SoundMoment[] {
  if (previous === null || previous.sessionId !== next.sessionId) return [];
  const phaseChanged = previous.flow.phase !== next.flow.phase;
  return [
    ...(phaseChanged ? phaseMoments(next) : []),
    ...questionMoments(previous, next, phaseChanged),
  ];
}

/** The blows of one boss round as sounds: a throw as each bauble leaves, a hit as it lands, and the Grinch's fall. */
export function battleMoments(plan: BattlePlan): SoundMoment[] {
  const moments: SoundMoment[] = [];
  plan.hits.forEach((hit, index) => {
    // The same two recordings, a little different each time, so ten throws do not sound like one machine.
    moments.push({
      cue: 'sfx-throw',
      delayMs: Math.round(hit.launchAt * 1000),
      rate: Number((0.94 + ((index * 3) % 5) * 0.03).toFixed(3)),
    });
    moments.push({
      cue: 'sfx-hit',
      delayMs: Math.round(hit.impactAt * 1000),
      rate: Number((0.95 + ((index * 2) % 4) * 0.05).toFixed(3)),
    });
  });
  if (plan.fallsAt !== null) {
    moments.push({ cue: 'sfx-boss-down', delayMs: Math.round(plan.fallsAt * 1000) });
  }
  return moments;
}
