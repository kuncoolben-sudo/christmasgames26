import { BOSS_DAMAGE_PER_CORRECT, type DisplayView } from '@reindeer/shared';
import { t } from '../../../i18n';
import { textFor } from '../../../i18n/game-text';

/**
 * The battle against the Grinch, as plain data and pure functions of time.
 *
 * The SERVER decides everything that counts — who answered right, the shared strength (HP), the scores. This file only
 * turns the published result of a revealed question into a short choreography: each team that answered right throws a
 * bauble at the Grinch, one after another in team order, and the strength meter drops as each one lands. Times are in
 * seconds since the reveal. Nothing here touches the GPU or the DOM, so it is tested directly.
 */

/** Pause after the reveal before the first throw. */
export const BATTLE_LEAD_SECONDS = 0.5;
/** Delay between one team's throw and the next. */
export const BATTLE_STAGGER_SECONDS = 0.38;
/** How long a bauble is in the air. */
export const BATTLE_FLIGHT_SECONDS = 0.85;
/** After the last blow of a knock-out: how long he stands there before he topples … */
export const BATTLE_FALL_DELAY_SECONDS = 0.35;
/** … and how long the fall takes. */
export const BATTLE_FALL_SECONDS = 0.9;
/** A reindeer's throw (or cheer) lasts this long. */
export const BATTLE_THROW_SECONDS = 0.7;
/** The flash where a bauble lands. */
export const BATTLE_BURST_SECONDS = 0.38;

/** The part of the published view the battle depends on. */
export type BattleSource = Pick<DisplayView, 'flow' | 'boss' | 'activeQuestion' | 'teams'>;

export interface PublishedRound {
  /** Same key = same round: a round is played once, never again. */
  key: string;
  /** The answers have been revealed (before that nobody knows who was right). */
  revealed: boolean;
  /** Teams that answered right, in team order. Empty before the reveal. */
  hitTeamIds: readonly string[];
}

export interface PublishedBattle {
  /** The boss question on the screen, or `null` when there is none. */
  round: PublishedRound | null;
  /** The published strength: this question's hits are not in it until the reveal. */
  hp: number;
  maxHp: number;
}

/** What the published view says about the battle. */
export function publishedBattle(view: BattleSource): PublishedBattle {
  const { flow, boss, activeQuestion, teams } = view;
  const strength = { hp: boss.hp, maxHp: boss.maxHp };
  if (flow.phase !== 'boss_question' || !flow.question || !activeQuestion) {
    return { round: null, ...strength };
  }
  const reveal = activeQuestion.reveal;
  const teamNo = new Map(teams.map((team) => [team.id, team.teamNo]));
  const hitTeamIds = reveal
    ? reveal.results
        .filter((result) => result.outcome === 'correct')
        .map((result) => result.teamId)
        .sort((a, b) => (teamNo.get(a) ?? 0) - (teamNo.get(b) ?? 0))
    : [];
  return {
    round: { key: `boss:${flow.question.index}`, revealed: reveal !== null, hitTeamIds },
    ...strength,
  };
}

export interface BattleHit {
  teamId: string;
  launchAt: number;
  impactAt: number;
  /** The strength the meter shows before this blow lands, and after it. */
  hpBefore: number;
  hpAfter: number;
}

/** A right answer with nothing left to hit: the team cheers instead. */
export interface BattleCheer {
  teamId: string;
  at: number;
}

export interface BattlePlan {
  key: string;
  /** The blows that take strength away, in the order they land. */
  hits: readonly BattleHit[];
  cheers: readonly BattleCheer[];
  hpStart: number;
  hpEnd: number;
  maxHp: number;
  /** The moment he starts to topple (the last blow took his last strength), or `null`. */
  fallsAt: number | null;
  /** The whole show is over by now. */
  endsAt: number;
}

/**
 * The choreography of one revealed round. `hpBefore` is the strength published BEFORE the reveal and `hpAfter` the one
 * published after it; the blows take the meter from the first to the second, ten at a time, and a team whose answer
 * arrives after the strength has run out simply cheers (every right answer still scores its points).
 */
export function planRound(
  round: Pick<PublishedRound, 'key' | 'hitTeamIds'>,
  hpBefore: number,
  hpAfter: number,
  maxHp: number,
  damage: number = BOSS_DAMAGE_PER_CORRECT,
): BattlePlan {
  const hits: BattleHit[] = [];
  const cheers: BattleCheer[] = [];
  let hp = hpBefore;
  round.hitTeamIds.forEach((teamId, order) => {
    const launchAt = BATTLE_LEAD_SECONDS + order * BATTLE_STAGGER_SECONDS;
    if (hp > hpAfter) {
      const next = Math.max(hpAfter, hp - damage);
      hits.push({
        teamId,
        launchAt,
        impactAt: launchAt + BATTLE_FLIGHT_SECONDS,
        hpBefore: hp,
        hpAfter: next,
      });
      hp = next;
    } else {
      cheers.push({ teamId, at: launchAt });
    }
  });

  const last = hits[hits.length - 1];
  const fallsAt = last && last.hpAfter === 0 ? last.impactAt + BATTLE_FALL_DELAY_SECONDS : null;
  const lastCheer = cheers.reduce((latest, cheer) => Math.max(latest, cheer.at), 0);
  const endsAt =
    fallsAt !== null
      ? fallsAt + BATTLE_FALL_SECONDS
      : Math.max(last?.impactAt ?? 0, lastCheer + BATTLE_THROW_SECONDS) + 0.4;
  return { key: round.key, hits, cheers, hpStart: hpBefore, hpEnd: hp, maxHp, fallsAt, endsAt };
}

/** The strength the meter shows `t` seconds after the reveal. */
export function hpAt(plan: BattlePlan, t: number): number {
  let shown = plan.hpStart;
  for (const hit of plan.hits) {
    if (t >= hit.impactAt) shown = hit.hpAfter;
  }
  return shown;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** How the Grinch is doing `t` seconds in: recoiling from the latest blows (0 … 1) and how far he has fallen (0 … 1). */
export function grinchReaction(plan: BattlePlan | null, t: number): { hit: number; down: number } {
  if (!plan) return { hit: 0, down: 0 };
  let hit = 0;
  for (const blow of plan.hits) {
    const since = t - blow.impactAt;
    if (since < 0) continue;
    hit += since < 0.06 ? since / 0.06 : Math.exp(-(since - 0.06) / 0.22);
  }
  const down = plan.fallsAt === null ? 0 : clamp01((t - plan.fallsAt) / BATTLE_FALL_SECONDS);
  return { hit: Math.min(1, hit), down };
}

/** How far a bauble has flown (0 = just thrown … 1 = landing), or `null` when it is not in the air. */
export function flightProgress(hit: BattleHit, t: number): number | null {
  const u = (t - hit.launchAt) / BATTLE_FLIGHT_SECONDS;
  return u > 0 && u < 1 ? u : null;
}

/** The flash where a bauble landed: 0 … 1 over its short life, or `null` when there is none to show. */
export function burstProgress(hit: BattleHit, t: number): number | null {
  const u = (t - hit.impactAt) / BATTLE_BURST_SECONDS;
  return u >= 0 && u < 1 ? u : null;
}

/** A reindeer's throw (or cheer): a smooth 0 → 1 → 0 swell over `BATTLE_THROW_SECONDS` from the moment it starts. */
export function throwPulse(startsAt: number | null, t: number): number {
  if (startsAt === null) return 0;
  const u = (t - startsAt) / BATTLE_THROW_SECONDS;
  return u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0;
}

/** When each team's reindeer throws or cheers in this round, by team id. */
export function throwTimes(plan: BattlePlan): ReadonlyMap<string, number> {
  const times = new Map<string, number>();
  for (const hit of plan.hits) times.set(hit.teamId, hit.launchAt);
  for (const cheer of plan.cheers) times.set(cheer.teamId, cheer.at);
  return times;
}

/**
 * The line under the arena once a boss question has been revealed: the result in words, for everyone in the room (the
 * boss is named in the words of the game being played).
 */
export function battleCaption(
  view: BattleSource & Pick<DisplayView, 'game'>,
  shownHp: number,
): string | null {
  const { round } = publishedBattle(view);
  if (!round?.revealed) return null;
  if (shownHp === 0) return textFor(view.game)('display.boss.down');
  if (round.hitTeamIds.length === 0) return t('display.boss.noHits');
  return `${t('display.boss.hits', { count: round.hitTeamIds.length })} · ${t(
    'display.boss.strengthLeft',
    { hp: shownHp },
  )}`;
}
