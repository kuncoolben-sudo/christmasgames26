import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BoxGeometry,
  Color,
  Object3D,
  Vector3,
  type Group,
  type InstancedMesh,
  type Mesh,
  type MeshBasicMaterial,
} from 'three';
import type { PublicTeamView } from '@reindeer/shared';
import { mergeBlockOutline, mergeBlocks, type Block } from '../core/blocks';
import type { Vec3 } from '../core/geometry';
import { useToonKit } from '../core/toon-kit';
import type { BattleDirector } from './BattleDirector';
import { burstProgress, flightProgress, type BattlePlan } from './battle';
import { arcDirection, arcPoint, throwOrigin } from './arena-layout';
import { sparkAt, SPARK_DIRECTIONS } from './gloomy-battle';

/** How high the throws arc above the straight line to the boss. */
const ARC_HEIGHT = 2.1;
const GOLD = '#ffc61a';
const SPARK_GOLD = new Color('#ffd23f');

/** What the teams throw: game 1's glass baubles, or game 2's block fireworks, which burst into cubes where they land. */
export type ProjectileLook = 'bauble' | 'firework';

/** A firework rocket, pointing up (+y) — it is turned along its flight. Its body is drawn apart, in the team's colour. */
const ROCKET_BODY: Vec3 = [0.2, 0.46, 0.2];
const ROCKET_TRIM: Block[] = [
  { size: [0.15, 0.12, 0.15], color: GOLD, position: [0, 0.29, 0] },
  { size: [0.08, 0.09, 0.08], color: GOLD, position: [0, 0.39, 0] },
  { size: [0.23, 0.06, 0.23], color: '#ffffff', position: [0, 0.12, 0] },
  { size: [0.46, 0.13, 0.05], color: GOLD, position: [0, -0.2, 0] },
  { size: [0.05, 0.13, 0.46], color: GOLD, position: [0, -0.2, 0] },
];

export interface ProjectilesProps {
  teams: readonly PublicTeamView[];
  plan: BattlePlan | null;
  director: BattleDirector;
  look: ProjectileLook;
  /** Where every throw lands. */
  target: Vec3;
}

const UP = new Vector3(0, 1, 0);
const heading = new Vector3();
const dummy = new Object3D();

/**
 * What the teams throw — one per team, in the team's colour — and the flash where each one lands (game 2's fireworks also
 * burst into cubes). Nothing is drawn unless a round is playing; every position is a function of the time since the reveal.
 */
export function Projectiles({ teams, plan, director, look, target }: ProjectilesProps) {
  const kit = useToonKit();
  const throws = useRef<(Group | null)[]>([]);
  const flames = useRef<(Mesh | null)[]>([]);
  const bursts = useRef<(Mesh | null)[]>([]);
  // The flash of each team fades on its own material (R3F creates and disposes them with the meshes).
  const burstMaterials = useRef<(MeshBasicMaterial | null)[]>([]);
  const sparks = useRef<InstancedMesh>(null);
  const indexOf = useMemo(() => new Map(teams.map((team, index) => [team.id, index])), [teams]);
  const rocket = useMemo(
    () => ({
      body: new BoxGeometry(...ROCKET_BODY),
      trim: mergeBlocks(ROCKET_TRIM),
      shell: mergeBlockOutline([{ size: ROCKET_BODY, color: '#000000' }, ...ROCKET_TRIM], 0.03),
      cube: new BoxGeometry(1, 1, 1),
    }),
    [],
  );
  useEffect(
    () => () => {
      rocket.body.dispose();
      rocket.trim.dispose();
      rocket.shell.dispose();
      rocket.cube.dispose();
    },
    [rocket],
  );
  const sparkCount = look === 'firework' ? teams.length * SPARK_DIRECTIONS.length : 0;

  // Every other cube of a team's burst is in its colour, the rest gold.
  useLayoutEffect(() => {
    const mesh = sparks.current;
    if (!mesh) return;
    const color = new Color();
    teams.forEach((team, index) => {
      SPARK_DIRECTIONS.forEach((_direction, k) => {
        const at = index * SPARK_DIRECTIONS.length + k;
        mesh.setColorAt(at, k % 2 === 0 ? color.set(team.color) : SPARK_GOLD);
        dummy.scale.setScalar(1e-4);
        dummy.updateMatrix();
        mesh.setMatrixAt(at, dummy.matrix);
      });
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
  }, [teams, sparkCount]);

  useFrame((state) => {
    const elapsed = plan ? director.elapsed() : 0;
    teams.forEach((_team, index) => {
      const thrown = throws.current[index];
      const burst = bursts.current[index];
      if (thrown) thrown.visible = false;
      if (burst) burst.visible = false;
    });
    // Every cube is folded away; those of the bursts in the air right now are put back below.
    const cubes = sparks.current;
    if (cubes) {
      dummy.position.set(0, -10, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1e-4);
      dummy.updateMatrix();
      for (let at = 0; at < sparkCount; at += 1) cubes.setMatrixAt(at, dummy.matrix);
      cubes.instanceMatrix.needsUpdate = true;
    }
    if (plan) {
      for (const hit of plan.hits) {
        const index = indexOf.get(hit.teamId);
        if (index === undefined) continue;
        const thrown = throws.current[index];
        const burst = bursts.current[index];
        const flight = flightProgress(hit, elapsed);
        const from = throwOrigin(index);
        if (thrown && flight !== null) {
          const [x, y, z] = arcPoint(from, target, flight, ARC_HEIGHT);
          thrown.position.set(x, y, z);
          if (look === 'firework') {
            heading.set(...arcDirection(from, target, flight, ARC_HEIGHT));
            thrown.quaternion.setFromUnitVectors(UP, heading);
            const flame = flames.current[index];
            if (flame) flame.scale.set(1, 0.75 + 0.5 * Math.abs(Math.sin(elapsed * 37 + index)), 1);
          } else {
            thrown.rotation.set(flight * 9, flight * 7, 0);
          }
          thrown.visible = true;
        }
        const flash = burstProgress(hit, elapsed);
        if (burst && flash !== null) {
          burst.position.set(target[0], target[1], target[2] + 0.35);
          burst.quaternion.copy(state.camera.quaternion);
          burst.scale.setScalar(0.5 + 2.4 * flash);
          const material = burstMaterials.current[index];
          if (material) material.opacity = 1 - flash;
          burst.visible = true;
        }
        if (cubes) {
          SPARK_DIRECTIONS.forEach((direction, k) => {
            const spark = sparkAt(target, direction, elapsed - hit.impactAt);
            if (!spark) return;
            const at = index * SPARK_DIRECTIONS.length + k;
            dummy.position.set(...spark.position);
            dummy.rotation.set(elapsed * 6 + k, elapsed * 4, 0);
            dummy.scale.setScalar(Math.max(spark.size, 1e-4));
            dummy.updateMatrix();
            cubes.setMatrixAt(at, dummy.matrix);
          });
        }
      }
    }
  });

  const cap = kit.toon(GOLD);
  return (
    <group>
      {teams.map((team, index) => (
        <group key={team.id}>
          <group
            ref={(node) => {
              throws.current[index] = node;
            }}
            visible={false}
          >
            {look === 'firework' ? (
              <>
                <mesh geometry={rocket.body} material={kit.toon(team.color)} />
                <mesh geometry={rocket.trim} material={kit.vertex()} />
                <mesh geometry={rocket.shell} material={kit.outline(0)} />
                <mesh
                  ref={(node) => {
                    flames.current[index] = node;
                  }}
                  position={[0, -0.36, 0]}
                  material={kit.flat('#ffb347')}
                >
                  <boxGeometry args={[0.12, 0.24, 0.12]} />
                </mesh>
              </>
            ) : (
              <>
                <mesh material={kit.toon(team.color)}>
                  <sphereGeometry args={[0.27, 14, 10]} />
                </mesh>
                <mesh material={kit.outline(0.03)}>
                  <sphereGeometry args={[0.27, 14, 10]} />
                </mesh>
                <mesh position={[0, 0.29, 0]} material={cap}>
                  <cylinderGeometry args={[0.08, 0.1, 0.12, 8]} />
                </mesh>
              </>
            )}
          </group>
          <mesh
            ref={(node) => {
              bursts.current[index] = node;
            }}
            visible={false}
            renderOrder={15}
          >
            <ringGeometry args={[0.34, 0.5, 24]} />
            <meshBasicMaterial
              ref={(node) => {
                burstMaterials.current[index] = node;
              }}
              color="#fff2a8"
              transparent
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}
      {sparkCount > 0 ? (
        <instancedMesh
          key={sparkCount}
          ref={sparks}
          args={[rocket.cube, undefined, sparkCount]}
          material={kit.flat('#ffffff')}
          frustumCulled={false}
        />
      ) : null}
    </group>
  );
}
