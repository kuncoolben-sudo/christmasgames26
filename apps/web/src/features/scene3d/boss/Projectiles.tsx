import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import type { PublicTeamView } from '@reindeer/shared';
import { useToonKit } from '../core/toon-kit';
import type { BattleDirector } from './BattleDirector';
import { burstProgress, flightProgress, type BattlePlan } from './battle';
import { arcPoint, GRINCH_CHEST, throwOrigin } from './arena-layout';

/** How high the baubles arc above the straight line to the Grinch. */
const ARC_HEIGHT = 2.1;

export interface ProjectilesProps {
  teams: readonly PublicTeamView[];
  plan: BattlePlan | null;
  director: BattleDirector;
}

/**
 * The baubles the teams throw — one per team, in the team's colour — and the flash where each one lands. Nothing is drawn
 * unless a round is playing; every position is a function of the time since the reveal.
 */
export function Projectiles({ teams, plan, director }: ProjectilesProps) {
  const kit = useToonKit();
  const baubles = useRef<(Group | null)[]>([]);
  const bursts = useRef<(Mesh | null)[]>([]);
  // The flash of each team fades on its own material (R3F creates and disposes them with the meshes).
  const burstMaterials = useRef<(MeshBasicMaterial | null)[]>([]);
  const indexOf = useMemo(() => new Map(teams.map((team, index) => [team.id, index])), [teams]);

  useFrame((state) => {
    const elapsed = plan ? director.elapsed() : 0;
    teams.forEach((_team, index) => {
      const bauble = baubles.current[index];
      const burst = bursts.current[index];
      if (bauble) bauble.visible = false;
      if (burst) burst.visible = false;
    });
    if (!plan) return;
    for (const hit of plan.hits) {
      const index = indexOf.get(hit.teamId);
      if (index === undefined) continue;
      const bauble = baubles.current[index];
      const burst = bursts.current[index];
      const flight = flightProgress(hit, elapsed);
      if (bauble && flight !== null) {
        const [x, y, z] = arcPoint(throwOrigin(index), GRINCH_CHEST, flight, ARC_HEIGHT);
        bauble.position.set(x, y, z);
        bauble.rotation.set(flight * 9, flight * 7, 0);
        bauble.visible = true;
      }
      const flash = burstProgress(hit, elapsed);
      if (burst && flash !== null) {
        burst.position.set(GRINCH_CHEST[0], GRINCH_CHEST[1], GRINCH_CHEST[2] + 0.35);
        burst.quaternion.copy(state.camera.quaternion);
        burst.scale.setScalar(0.5 + 2.4 * flash);
        const material = burstMaterials.current[index];
        if (material) material.opacity = 1 - flash;
        burst.visible = true;
      }
    }
  });

  const cap = kit.toon('#ffc61a');
  return (
    <group>
      {teams.map((team, index) => (
        <group key={team.id}>
          <group
            ref={(node) => {
              baubles.current[index] = node;
            }}
            visible={false}
          >
            <mesh material={kit.toon(team.color)}>
              <sphereGeometry args={[0.27, 14, 10]} />
            </mesh>
            <mesh material={kit.outline(0.03)}>
              <sphereGeometry args={[0.27, 14, 10]} />
            </mesh>
            <mesh position={[0, 0.29, 0]} material={cap}>
              <cylinderGeometry args={[0.08, 0.1, 0.12, 8]} />
            </mesh>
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
    </group>
  );
}
