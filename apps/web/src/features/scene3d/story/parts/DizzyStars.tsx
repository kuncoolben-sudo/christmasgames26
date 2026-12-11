import { useCallback, useRef } from 'react';
import type { Group } from 'three';
import { useToonKit } from '../../core/toon-kit';
import type { Vec3 } from '../../../cinematics/track';
import { useStageFrame } from '../stage/stage-time';

const STAR_COUNT = 5;

export interface StarsState {
  /** Where the ring circles (the middle of it). */
  position: Vec3;
  /** 0 = gone … 1 = a full ring: the stars shrink away as the head clears. */
  level: number;
}

/** The little yellow stars that circle the head of a beaten Grinch. They orbit with the film's clock, so a still shows a ring. */
export function DizzyStars({ track }: { track: (time: number) => StarsState }) {
  const kit = useToonKit();
  const root = useRef<Group>(null);
  const stars = useRef<(Group | null)[]>([]);

  const apply = useCallback(
    (time: number) => {
      const state = track(time);
      const ring = root.current;
      if (!ring) return;
      ring.visible = state.level > 0.02;
      if (!ring.visible) return;
      ring.position.set(state.position[0], state.position[1], state.position[2]);
      ring.scale.setScalar(state.level);
      stars.current.forEach((star, index) => {
        if (!star) return;
        const angle = time * 3.2 + (index * Math.PI * 2) / STAR_COUNT;
        star.position.set(
          Math.cos(angle) * 0.85,
          Math.sin(time * 5 + index) * 0.08,
          Math.sin(angle) * 0.5,
        );
        star.rotation.y = time * 4;
      });
    },
    [track],
  );
  useStageFrame(apply);

  const paint = kit.flat('#ffd23f');
  return (
    <group ref={root} visible={false}>
      {Array.from({ length: STAR_COUNT }, (_, index) => (
        <group
          key={index}
          ref={(star) => {
            stars.current[index] = star;
          }}
        >
          <mesh material={paint}>
            <octahedronGeometry args={[0.17, 0]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
