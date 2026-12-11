import { useEffect, useMemo } from 'react';
import { useToonKit } from '../../core/toon-kit';
import { buildPresentsPile } from '../../scenery/presents';
import { Cave, Mountain } from '../../scenery/Mountain';
import { Pines, type PineSpot } from '../../scenery/Pines';
import { seeded } from '../../scenery/random';
import { XmasTree } from '../../scenery/XmasTree';
import { CAVE, CAVE_FRONT, LEDGE, MOUNTAIN, TREE_SPOT, WORLD_RADIUS } from '../choreography/world';

const SNOW = '#eef4fb';

/** Places the pines may not stand: the village, the field where the sleigh comes down, the foot of the mountain. */
function blocked(x: number, z: number): boolean {
  const inVillage = x > -24 && x < 22 && z > -15 && z < 9;
  const field = Math.hypot(x - 11, z - 1) < 20;
  const mountain = Math.hypot(x - MOUNTAIN.x, z - MOUNTAIN.z) < 13 && z > -26;
  const frontOfMountain = Math.hypot(x - CAVE_FRONT[0], z - CAVE_FRONT[2]) < 13;
  const lane = z > 4 && z < 26 && x > -30 && x < 30;
  return inVillage || field || mountain || frontOfMountain || lane;
}

function scatterPines(count: number): PineSpot[] {
  const random = seeded(4812);
  const spots: PineSpot[] = [];
  let guard = 0;
  while (spots.length < count && guard < 4000) {
    guard += 1;
    const angle = random() * Math.PI * 2;
    const radius = 14 + random() * 52;
    const x = Math.cos(angle) * radius + 4;
    const z = Math.sin(angle) * radius - 6;
    if (blocked(x, z)) continue;
    spots.push({ x, z, scale: 0.85 + random() * 1.15 });
  }
  return spots;
}

/** The far hills: big white mounds half sunk in the snow, round the whole horizon, so the ground never just ends. */
function hillRing(): { x: number; z: number; radius: number; height: number }[] {
  const random = seeded(77);
  return Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2 + random() * 0.2;
    const distance = 58 + random() * 10;
    return {
      x: Math.cos(angle) * distance,
      z: Math.sin(angle) * distance - 6,
      radius: 11 + random() * 8,
      height: 0.35 + random() * 0.25,
    };
  });
}

/** The snow field, the horizon of hills, the pines, the Grinch's mountain and the ledge he watches from. */
export function StoryTerrain({ showPresents = true }: { showPresents?: boolean }) {
  const kit = useToonKit();
  const pines = useMemo(() => scatterPines(96), []);
  const hills = useMemo(() => hillRing(), []);
  const pile = useMemo(() => buildPresentsPile(), []);
  useEffect(() => () => pile.dispose(), [pile]);
  const snow = kit.toon(SNOW);

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} material={snow}>
        <circleGeometry args={[WORLD_RADIUS, 72]} />
      </mesh>
      {hills.map((hill) => (
        <mesh
          key={`${hill.x.toFixed(1)}:${hill.z.toFixed(1)}`}
          position={[hill.x, -hill.radius * (1 - hill.height), hill.z]}
          scale={[1, hill.height * 1.1, 1]}
          material={snow}
        >
          <sphereGeometry args={[hill.radius, 24, 12]} />
        </mesh>
      ))}
      <Pines spots={pines} />
      <Mountain {...MOUNTAIN} />
      <Cave position={CAVE.position} turn={CAVE.turn} lean={CAVE.lean} width={CAVE.width} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[CAVE_FRONT[0] - 0.5, 0.02, CAVE_FRONT[2] + 0.4]}
        scale={[4.2, 2.6, 1]}
        material={kit.flat('#8cf06a', 0.18)}
      >
        <circleGeometry args={[1, 28]} />
      </mesh>
      <group position={[...LEDGE.centre]}>
        <mesh material={kit.toon('#7d8fae')}>
          <cylinderGeometry args={[LEDGE.radius, LEDGE.radius * 1.15, 0.7, 9]} />
        </mesh>
        <mesh material={kit.outline(0.05)}>
          <cylinderGeometry args={[LEDGE.radius, LEDGE.radius * 1.15, 0.7, 9]} />
        </mesh>
        <mesh position={[0, 0.36, 0]} material={kit.toon('#ffffff')}>
          <cylinderGeometry args={[LEDGE.radius * 0.92, LEDGE.radius * 0.96, 0.12, 9]} />
        </mesh>
      </group>
      <XmasTree position={TREE_SPOT} />
      {showPresents ? (
        <>
          <mesh
            geometry={pile}
            material={kit.vertex()}
            position={[TREE_SPOT[0] + 2.7, 0, TREE_SPOT[2] + 1.6]}
            scale={0.95}
            rotation={[0, -0.4, 0]}
          />
          <mesh
            geometry={pile}
            material={kit.vertex()}
            position={[TREE_SPOT[0] - 2.9, 0, TREE_SPOT[2] + 1.9]}
            scale={0.8}
            rotation={[0, 0.7, 0]}
          />
        </>
      ) : null}
    </group>
  );
}
