import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, DoubleSide, Object3D, type InstancedMesh } from 'three';
import {
  CONFETTI_COLORS,
  confettiAt,
  confettiPieces,
  type ConfettiArea,
} from '../../podium/confetti';
import { useStageFrame } from '../stage/stage-time';

/** How long the first pieces take to all get going: the shower swells instead of switching on. */
const RELEASE_SECONDS = 2.2;

export interface StoryConfettiProps {
  area: ConfettiArea;
  /** Seconds since the shower began at this moment of the film: below 0 there is none yet. */
  age: (time: number) => number;
  count?: number;
}

/**
 * A shower of confetti that is a pure function of the film's time (so a still, a scrub and a pause all show the right
 * picture): it starts at the top, pieces joining one after another, and keeps falling round and round while the film plays.
 * The maths of one piece is the podium's.
 */
export function StoryConfetti({ area, age, count = 150 }: StoryConfettiProps) {
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  const pieces = useMemo(() => confettiPieces(count, area, 5150), [count, area]);
  const dummy = useMemo(() => new Object3D(), []);

  useLayoutEffect(() => {
    const instances = mesh.current;
    if (!instances) return;
    const paint = new Color();
    pieces.forEach((piece, index) => {
      instances.setColorAt(index, paint.set(CONFETTI_COLORS[piece.color] ?? '#ffffff'));
    });
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    invalidate();
  }, [pieces, invalidate]);

  const apply = useCallback(
    (time: number) => {
      const instances = mesh.current;
      if (!instances) return;
      const since = age(time);
      const range = area.top - area.bottom;
      pieces.forEach((piece, index) => {
        const mine = since - piece.offset * RELEASE_SECONDS;
        if (mine < 0) {
          dummy.position.set(0, -50, 0);
          dummy.scale.setScalar(0);
        } else {
          const pose = confettiAt(piece, area, mine);
          // Each piece starts at the top, whatever its place in the usual loop, then falls and wraps.
          const fallen = (mine * piece.speed) % range;
          dummy.position.set(pose.x, area.top - fallen, pose.z);
          dummy.rotation.set(pose.rx, pose.ry, pose.rz);
          dummy.scale.setScalar(piece.scale);
        }
        dummy.updateMatrix();
        instances.setMatrixAt(index, dummy.matrix);
      });
      instances.instanceMatrix.needsUpdate = true;
    },
    [age, area, dummy, pieces],
  );
  useStageFrame(apply);

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      <planeGeometry args={[0.2, 0.3]} />
      <meshBasicMaterial side={DoubleSide} toneMapped={false} fog={false} />
    </instancedMesh>
  );
}
