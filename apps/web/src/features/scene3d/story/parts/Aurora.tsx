import { useCallback, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  type BufferAttribute,
  type Mesh,
  type MeshBasicMaterial,
} from 'three';
import {
  mixHex,
  RIBBON_COLUMNS,
  RIBBON_ROWS,
  RIBBONS,
  ribbonLight,
  ribbonPoint,
  type Ribbon,
  type RibbonPoint,
} from '../props/aurora';
import { useStageFrame } from '../stage/stage-time';

const COLUMNS = RIBBON_COLUMNS + 1;
const ROWS = RIBBON_ROWS + 1;

function ribbonGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(new Float32Array(COLUMNS * ROWS * 3), 3),
  );
  geometry.setAttribute(
    'color',
    new Float32BufferAttribute(new Float32Array(COLUMNS * ROWS * 3), 3),
  );
  const indices: number[] = [];
  for (let row = 0; row < ROWS - 1; row += 1) {
    for (let column = 0; column < COLUMNS - 1; column += 1) {
      const a = row * COLUMNS + column;
      const b = a + 1;
      const c = a + COLUMNS;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  geometry.setIndex(indices);
  return geometry;
}

/**
 * The northern lights: translucent ribbons that sway across the night sky, brightest low down and fading to nothing at the
 * top and the ends. The maths (`props/aurora.ts`) is plain and tested; this only copies it into the vertices. `intensity`
 * (0 … 1) fades the whole thing in and out.
 */
export function Aurora({ intensity }: { intensity: (time: number) => number }) {
  const geometries = useMemo(() => RIBBONS.map(() => ribbonGeometry()), []);
  const meshes = useRef<(Mesh | null)[]>([]);
  const scratch = useMemo<RibbonPoint>(() => ({ x: 0, y: 0, z: 0 }), []);

  const apply = useCallback(
    (time: number) => {
      const level = Math.max(0, Math.min(1, intensity(time)));
      RIBBONS.forEach((ribbon: Ribbon, index) => {
        const mesh = meshes.current[index];
        const geometry = geometries[index];
        if (!mesh || !geometry) return;
        mesh.visible = level > 0.01;
        if (!mesh.visible) return;
        (mesh.material as MeshBasicMaterial).opacity = 0.75 * level;
        const position = geometry.getAttribute('position') as BufferAttribute;
        const color = geometry.getAttribute('color') as BufferAttribute;
        for (let row = 0; row < ROWS; row += 1) {
          const v = row / (ROWS - 1);
          const [r, g, b] = mixHex(ribbon.low, ribbon.high, v);
          for (let column = 0; column < COLUMNS; column += 1) {
            const u = column / (COLUMNS - 1);
            const at = ribbonPoint(ribbon, u, v, time, scratch);
            const light = ribbonLight(u, v, time);
            const i = row * COLUMNS + column;
            position.setXYZ(i, at.x, at.y, at.z);
            color.setXYZ(i, r * light, g * light, b * light);
          }
        }
        position.needsUpdate = true;
        color.needsUpdate = true;
      });
    },
    [geometries, intensity, scratch],
  );
  useStageFrame(apply);

  return (
    <group>
      {RIBBONS.map((ribbon, index) => (
        <mesh
          key={ribbon.phase}
          ref={(mesh) => {
            meshes.current[index] = mesh;
          }}
          geometry={geometries[index]}
          frustumCulled={false}
          renderOrder={2}
          visible={false}
        >
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={0}
            side={DoubleSide}
            blending={AdditiveBlending}
            depthWrite={false}
            fog={false}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}
