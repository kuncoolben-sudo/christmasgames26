import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { BoxGeometry, Color, Object3D, type InstancedMesh } from 'three';
import { useToonKit } from '../../core/toon-kit';
import { useStageFrame } from '../stage/stage-time';
import { ARC, arcBlockScale, rainbowBlocks } from './rainbow';

/** The rainbow over the square, grown to `reveal(time)` (0 … 1) of its length: one instanced mesh, lit by nothing. */
export function Rainbow({ reveal }: { reveal: (time: number) => number }) {
  const kit = useToonKit();
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  const blocks = useMemo(() => rainbowBlocks(), []);
  const box = useMemo(() => new BoxGeometry(0.86, ARC.band, 0.5), []);
  const dummy = useMemo(() => new Object3D(), []);
  const shown = useRef(-1);

  useLayoutEffect(() => {
    const instances = mesh.current;
    if (!instances) return;
    const paint = new Color();
    blocks.forEach((block, index) => instances.setColorAt(index, paint.set(block.color)));
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    invalidate();
  }, [blocks, invalidate]);

  const apply = useCallback(
    (time: number) => {
      const instances = mesh.current;
      if (!instances) return;
      const level = Math.round(Math.min(1, Math.max(0, reveal(time))) * 400) / 400;
      if (level === shown.current) return;
      shown.current = level;
      instances.visible = level > 0;
      blocks.forEach((block, index) => {
        const scale = arcBlockScale(block, level);
        dummy.position.set(...block.position);
        dummy.rotation.set(0, 0, block.turn);
        dummy.scale.setScalar(Math.max(scale, 1e-4));
        dummy.updateMatrix();
        instances.setMatrixAt(index, dummy.matrix);
      });
      instances.instanceMatrix.needsUpdate = true;
    },
    [reveal, blocks, dummy],
  );
  useStageFrame(apply);

  return (
    <instancedMesh
      ref={mesh}
      args={[box, undefined, blocks.length]}
      material={kit.flat('#ffffff')}
      frustumCulled={false}
      visible={false}
    />
  );
}
