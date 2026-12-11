import { useLayoutEffect, useRef } from 'react';
import { Color, Object3D, type InstancedMesh } from 'three';
import { LANE_SPACING, laneY, laneZ } from './track-layout';

const BULB_COLORS = ['#ff4d5e', '#ffd23f', '#5ee08a', '#5db7ff'] as const;
const SPACING = 0.95;
const FIRST_X = -30;
const COUNT = 64;

/**
 * A string of festive bulbs along the top of the hillside wall behind the highest lane — one instanced mesh, one draw
 * call. The bulbs hang a little lower in the middle of each span, like a real string.
 */
export function LightString() {
  const bulbs = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = bulbs.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    const wallZ = laneZ(0) - LANE_SPACING / 2 + 0.02;
    for (let i = 0; i < COUNT; i += 1) {
      const sag = Math.sin(((i % 6) / 6) * Math.PI) * 0.22;
      dummy.position.set(FIRST_X + i * SPACING, laneY(0) + 0.28 - sag, wallZ);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(BULB_COLORS[i % BULB_COLORS.length] ?? '#ffffff'));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={bulbs} args={[undefined, undefined, COUNT]} frustumCulled={false}>
      <sphereGeometry args={[0.15, 8, 6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}
