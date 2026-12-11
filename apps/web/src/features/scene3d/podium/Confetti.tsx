import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, DoubleSide, Object3D, type InstancedMesh } from 'three';
import { CONFETTI_COLORS, confettiAt, confettiPieces, type ConfettiArea } from './confetti';

const MAX_STEP_SECONDS = 0.05;
/** The frame a still (paused, reduced-motion) scene shows: pieces already spread over the whole height. */
const STILL_TIME = 4;

export interface ConfettiProps {
  animate: boolean;
  area: ConfettiArea;
  count?: number;
}

/** A shower of confetti: one instanced mesh of flat paper pieces, moved on the CPU from `confettiAt`. */
export function Confetti({ animate, area, count = 150 }: ConfettiProps) {
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  const pieces = useMemo(() => confettiPieces(count, area), [count, area]);
  const dummy = useMemo(() => new Object3D(), []);
  const clock = useRef(STILL_TIME);

  const place = useCallback(
    (time: number) => {
      const instances = mesh.current;
      if (!instances) return;
      pieces.forEach((piece, index) => {
        const pose = confettiAt(piece, area, time);
        dummy.position.set(pose.x, pose.y, pose.z);
        dummy.rotation.set(pose.rx, pose.ry, pose.rz);
        dummy.scale.setScalar(piece.scale);
        dummy.updateMatrix();
        instances.setMatrixAt(index, dummy.matrix);
      });
      instances.instanceMatrix.needsUpdate = true;
    },
    [pieces, area, dummy],
  );

  useLayoutEffect(() => {
    const instances = mesh.current;
    if (!instances) return;
    const paint = new Color();
    pieces.forEach((piece, index) => {
      instances.setColorAt(index, paint.set(CONFETTI_COLORS[piece.color] ?? '#ffffff'));
    });
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    place(clock.current);
    invalidate();
  }, [pieces, place, invalidate]);

  useEffect(() => {
    if (!animate) {
      // Paused or reduced motion: one moment of the shower, hanging in the air.
      place(STILL_TIME);
      invalidate();
    }
  }, [animate, place, invalidate]);

  useFrame((_, delta) => {
    if (!animate) return;
    clock.current += Math.min(delta, MAX_STEP_SECONDS);
    place(clock.current);
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      <planeGeometry args={[0.2, 0.3]} />
      <meshBasicMaterial side={DoubleSide} toneMapped={false} fog={false} />
    </instancedMesh>
  );
}
