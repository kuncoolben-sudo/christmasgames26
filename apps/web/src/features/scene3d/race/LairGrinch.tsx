import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Grinch, type GrinchHandle } from '../characters/Grinch';
import { grinchPose } from '../characters/grinch-pose';

/** The Grinch at his lair is smaller than in the arena: he is far from the camera and the track is the star. */
const LAIR_SCALE = 0.62;
/** He turns to watch the race come in from the left. */
const LAIR_TURN = -0.55;

export interface LairGrinchProps {
  /** Beaten: lying on his back, seeing stars. */
  down: boolean;
  /** Worn out: still standing, but slumped. */
  slump: boolean;
  /** Gloating while the race is on. */
  gloat: boolean;
  animate: boolean;
  still: boolean;
}

/** The Grinch's pose in the lair, from what the published state says about the battle. */
export function LairGrinch({ down, slump, gloat, animate, still }: LairGrinchProps) {
  const handle = useRef<GrinchHandle>(null);
  const clock = useRef(0);
  const invalidate = useThree((state) => state.invalidate);

  const place = (time: number) => {
    const grinch = handle.current;
    if (!grinch) return;
    grinch.apply(
      grinchPose({
        idle: time * 1.5,
        down: down ? 1 : 0,
        slump: slump ? 1 : 0,
        gloat: gloat ? 0.55 + 0.45 * Math.sin(time * 2.4) : 0,
      }),
    );
  };

  useLayoutEffect(() => {
    const root = handle.current?.root;
    if (root) {
      root.scale.setScalar(LAIR_SCALE);
      root.rotation.y = LAIR_TURN;
    }
    place(0);
    invalidate();
    // `place` only reads the props listed here and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [down, slump, gloat, still, invalidate]);

  useFrame((_, delta) => {
    if (!animate || still) return;
    clock.current += Math.min(delta, 0.05);
    place(clock.current);
  });

  return <Grinch ref={handle} />;
}
