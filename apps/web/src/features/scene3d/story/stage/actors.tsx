import { useCallback, useRef, type ReactNode, type RefObject } from 'react';
import type { Group } from 'three';
import type { FigureHandle } from '../../characters/BlockBuddy';
import { GrandpaTock } from '../../characters/GrandpaTock';
import { Gloomy, type GloomyHandle } from '../../characters/Gloomy';
import type { GloomyPose } from '../../characters/gloomy-pose';
import { Grinch, type GrinchHandle } from '../../characters/Grinch';
import type { GrinchPose } from '../../characters/grinch-pose';
import { Reindeer, type ReindeerHandle } from '../../characters/Reindeer';
import type { ReindeerPose } from '../../characters/pose';
import type { RacerComponent } from '../../characters/racer';
import { tockTransform, type TockPose } from '../../characters/tock-pose';
import { Santa, type SantaHandle } from '../../characters/Santa';
import type { SantaPose } from '../../characters/santa-pose';
import { applyPlacement, type Placement, type Posed } from './placement';
import { useStageFrame } from './stage-time';

/** What the film says about an actor at a moment: a function of the film's time, made once (outside the component). */
export type ActorTrack<T> = (time: number) => T;

/** Anything with a body to pose and a root to place: the three kinds of character share these two moves. */
interface Poseable<Pose> {
  readonly root: Group | null;
  apply(pose: Pose): void;
}

function useActorFrame<Pose>(
  actorRef: RefObject<Poseable<Pose> | null>,
  track: ActorTrack<Posed<Pose>>,
): void {
  const apply = useCallback(
    (time: number) => {
      const actor = actorRef.current;
      if (!actor) return;
      const state = track(time);
      if (actor.root) applyPlacement(actor.root, state.placement);
      if (state.placement.visible) actor.apply(state.pose);
    },
    [actorRef, track],
  );
  useStageFrame(apply);
}

export function StorySanta({
  track,
  shadow = true,
}: {
  track: ActorTrack<Posed<SantaPose>>;
  shadow?: boolean;
}) {
  const handle = useRef<SantaHandle>(null);
  useActorFrame(handle, track);
  return <Santa ref={handle} shadow={shadow} />;
}

export function StoryGrinch({ track }: { track: ActorTrack<Posed<GrinchPose>> }) {
  const handle = useRef<GrinchHandle>(null);
  useActorFrame(handle, track);
  return <Grinch ref={handle} />;
}

export interface StoryReindeerProps {
  track: ActorTrack<Posed<ReindeerPose>>;
  color: string;
  emoji: string;
  badge?: boolean;
  /** Which team character: game 1's reindeer (the default) or game 2's block character. */
  Racer?: RacerComponent;
}

export function StoryReindeer({
  track,
  color,
  emoji,
  badge = true,
  Racer = Reindeer,
}: StoryReindeerProps) {
  const handle = useRef<ReindeerHandle>(null);
  useActorFrame(handle, track);
  return <Racer ref={handle} color={color} emoji={emoji} badge={badge} />;
}

export function StoryGloomy({ track }: { track: ActorTrack<Posed<GloomyPose>> }) {
  const handle = useRef<GloomyHandle>(null);
  useActorFrame(handle, track);
  return <Gloomy ref={handle} />;
}

/** Grandpa Tock: his body moves like a team's block character, his arms also hold the watch up and wave. */
export function StoryTock({ track }: { track: ActorTrack<Posed<TockPose>> }) {
  const handle = useRef<FigureHandle>(null);
  const apply = useCallback(
    (time: number) => {
      const actor = handle.current;
      if (!actor) return;
      const state = track(time);
      if (actor.root) applyPlacement(actor.root, state.placement);
      if (state.placement.visible) actor.applyMove(tockTransform(state.pose));
    },
    [track],
  );
  useStageFrame(apply);
  return <GrandpaTock ref={handle} />;
}

/** A group that goes where a placement track says: for the things that have no limbs (a present, a snowball, the pile). */
export function Staged({ track, children }: { track: ActorTrack<Placement>; children: ReactNode }) {
  const root = useRef<Group>(null);
  const apply = useCallback(
    (time: number) => {
      if (root.current) applyPlacement(root.current, track(time));
    },
    [track],
  );
  useStageFrame(apply);
  return <group ref={root}>{children}</group>;
}
