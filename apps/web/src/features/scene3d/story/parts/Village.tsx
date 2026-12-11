import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, Color, Object3D, type InstancedMesh } from 'three';
import { useToonKit } from '../../core/toon-kit';
import {
  buildHouse,
  buildLampPost,
  buildSnowman,
  HOUSE,
  HOUSE_PALETTES,
  HOUSE_SPOTS,
  LAMP_SPOTS,
  panePlaces,
  SNOWMAN_SPOTS,
} from '../props/village-geometry';
import { useStageFrame } from '../stage/stage-time';
import { Glow } from './Glow';
import { createGlowTexture } from './glow-texture';

const DARK_PANE = new Color('#16264a');
const LIT_PANE = new Color('#ffd98a');
const HALO = new Color('#ffb347');

export interface VillageProps {
  /** How lit each house is, 0 (dark) … 1 (glowing), at a moment of the film. One number per house. */
  lit: (time: number) => readonly number[];
}

/**
 * The village square: a ring of little houses, lamp posts and snowmen. The houses' windows are separate instanced quads
 * whose colour follows `lit`, so the ending can switch the village on house by house.
 */
export function Village({ lit }: VillageProps) {
  const kit = useToonKit();
  const houses = useMemo(() => HOUSE_PALETTES.map((palette) => buildHouse(palette)), []);
  const lamp = useMemo(() => buildLampPost(), []);
  const snowman = useMemo(() => buildSnowman(), []);
  useEffect(
    () => () => {
      for (const geometry of [...houses, lamp, snowman]) geometry.dispose();
    },
    [houses, lamp, snowman],
  );

  const places = useMemo(() => panePlaces(), []);
  const panes = useRef<InstancedMesh>(null);
  const halos = useRef<InstancedMesh>(null);
  const haloTexture = useMemo(() => createGlowTexture(), []);
  useEffect(() => () => haloTexture.dispose(), [haloTexture]);

  useLayoutEffect(() => {
    const dummy = new Object3D();
    places.forEach((place, index) => {
      dummy.position.set(...place.position);
      dummy.rotation.set(0, place.yaw, 0);
      dummy.scale.set(HOUSE.paneSize[0], HOUSE.paneSize[1], 1);
      dummy.updateMatrix();
      panes.current?.setMatrixAt(index, dummy.matrix);
      dummy.scale.setScalar(3.1);
      dummy.position.set(
        place.position[0] + Math.sin(place.yaw) * 0.25,
        place.position[1],
        place.position[2] + Math.cos(place.yaw) * 0.25,
      );
      dummy.updateMatrix();
      halos.current?.setMatrixAt(index, dummy.matrix);
    });
    if (panes.current) panes.current.instanceMatrix.needsUpdate = true;
    if (halos.current) halos.current.instanceMatrix.needsUpdate = true;
  }, [places]);

  const paint = useMemo(() => new Color(), []);
  const apply = useCallback(
    (time: number) => {
      const levels = lit(time);
      places.forEach((place, index) => {
        const level = Math.max(0, Math.min(1, levels[place.house] ?? 0));
        paint.copy(DARK_PANE).lerp(LIT_PANE, level);
        panes.current?.setColorAt(index, paint);
        paint.copy(HALO).multiplyScalar(0.62 * level * level);
        halos.current?.setColorAt(index, paint);
      });
      if (panes.current?.instanceColor) panes.current.instanceColor.needsUpdate = true;
      if (halos.current?.instanceColor) halos.current.instanceColor.needsUpdate = true;
    },
    [lit, paint, places],
  );
  useStageFrame(apply);

  const outline = kit.outline(0.05);
  return (
    <group>
      {HOUSE_SPOTS.map((spot, index) => {
        const geometry = houses[spot.palette % houses.length];
        return (
          <group
            key={index}
            position={[spot.x, 0, spot.z]}
            rotation={[0, spot.yaw, 0]}
            scale={spot.scale}
          >
            <mesh geometry={geometry} material={kit.vertex()} />
            <mesh geometry={geometry} material={outline} />
          </group>
        );
      })}
      {LAMP_SPOTS.map(([x, z]) => (
        <group key={`${x},${z}`} position={[x, 0, z]}>
          <mesh geometry={lamp} material={kit.vertex()} />
          <mesh geometry={lamp} material={outline} />
          <Glow color="#ffd98a" size={3.4} position={[0, 3.25, 0.1]} opacity={0.5} />
        </group>
      ))}
      {SNOWMAN_SPOTS.map((spot) => (
        <group
          key={`${spot.x},${spot.z}`}
          position={[spot.x, 0, spot.z]}
          rotation={[0, spot.yaw, 0]}
          scale={spot.scale}
        >
          <mesh geometry={snowman} material={kit.vertex()} />
          <mesh geometry={snowman} material={outline} />
        </group>
      ))}
      <instancedMesh ref={panes} args={[undefined, undefined, places.length]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial toneMapped={false} fog={false} />
      </instancedMesh>
      <instancedMesh
        ref={halos}
        args={[undefined, undefined, places.length]}
        frustumCulled={false}
        renderOrder={3}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={haloTexture}
          transparent
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          fog={false}
        />
      </instancedMesh>
    </group>
  );
}
