import { useEffect, useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import { buildXmasTree } from './xmas-tree';

export interface XmasTreeProps {
  position: readonly [number, number, number];
  scale?: number;
}

/** The big decorated Christmas tree (docs/ARCHITECTURE.md §9: procedural stand-in art until the modelled assets). */
export function XmasTree({ position, scale = 1 }: XmasTreeProps) {
  const kit = useToonKit();
  const geometry = useMemo(() => buildXmasTree(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group position={[...position]} scale={scale}>
      <mesh geometry={geometry} material={kit.vertex()} />
      <mesh geometry={geometry} material={kit.outline(0.06)} />
    </group>
  );
}
