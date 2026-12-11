import { useLayoutEffect, useMemo, useRef } from 'react';
import { type Matrix4, Object3D, type InstancedMesh } from 'three';
import { useToonKit } from '../core/toon-kit';

export interface PineSpot {
  x: number;
  y?: number;
  z: number;
  scale?: number;
}

const TIERS = [
  { y: 1.0, radius: 1.15, height: 1.35, color: '#14803f' },
  { y: 1.75, radius: 0.9, height: 1.2, color: '#1b9a4d' },
  { y: 2.4, radius: 0.62, height: 1.05, color: '#14803f' },
  { y: 2.95, radius: 0.34, height: 0.7, color: '#ffffff' },
] as const;

/**
 * Pine trees as a few instanced meshes: any number of trees costs the same handful of draw calls. Each tree is a
 * trunk and three green tiers with a snowy tip; the tiers get the cartoon outline too.
 */
export function Pines({ spots }: { spots: readonly PineSpot[] }) {
  const kit = useToonKit();
  const trunk = useRef<InstancedMesh>(null);
  const tiers = [
    useRef<InstancedMesh>(null),
    useRef<InstancedMesh>(null),
    useRef<InstancedMesh>(null),
    useRef<InstancedMesh>(null),
  ];
  const outlines = [
    useRef<InstancedMesh>(null),
    useRef<InstancedMesh>(null),
    useRef<InstancedMesh>(null),
    useRef<InstancedMesh>(null),
  ];
  const trunkMaterial = kit.toon('#7b4a2a');
  const outline = kit.outline(0.05);

  const matrices = useMemo(() => {
    const dummy = new Object3D();
    const place = (spot: PineSpot, y: number): Matrix4 => {
      const scale = spot.scale ?? 1;
      dummy.position.set(spot.x, (spot.y ?? 0) + y * scale, spot.z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    };
    return {
      trunk: spots.map((spot) => place(spot, 0.3)),
      tiers: TIERS.map((tier) => spots.map((spot) => place(spot, tier.y))),
    };
  }, [spots]);

  useLayoutEffect(() => {
    matrices.trunk.forEach((matrix, i) => trunk.current?.setMatrixAt(i, matrix));
    if (trunk.current) trunk.current.instanceMatrix.needsUpdate = true;
    TIERS.forEach((_tier, t) => {
      for (const target of [tiers[t]?.current, outlines[t]?.current]) {
        if (!target) continue;
        matrices.tiers[t]?.forEach((matrix, i) => target.setMatrixAt(i, matrix));
        target.instanceMatrix.needsUpdate = true;
      }
    });
    // The refs are stable objects; only the matrices change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matrices]);

  if (spots.length === 0) return null;
  return (
    <group>
      <instancedMesh
        ref={trunk}
        args={[undefined, undefined, spots.length]}
        material={trunkMaterial}
      >
        <cylinderGeometry args={[0.18, 0.24, 0.6, 8]} />
      </instancedMesh>
      {TIERS.map((tier, t) => (
        <group key={tier.y}>
          <instancedMesh
            ref={tiers[t]}
            args={[undefined, undefined, spots.length]}
            material={kit.toon(tier.color)}
          >
            <coneGeometry args={[tier.radius, tier.height, 12]} />
          </instancedMesh>
          <instancedMesh
            ref={outlines[t]}
            args={[undefined, undefined, spots.length]}
            material={outline}
          >
            <coneGeometry args={[tier.radius, tier.height, 12]} />
          </instancedMesh>
        </group>
      ))}
    </group>
  );
}
