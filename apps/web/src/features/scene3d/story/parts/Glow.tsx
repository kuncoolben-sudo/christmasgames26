import { useEffect, useMemo, type Ref } from 'react';
import { AdditiveBlending, type Sprite } from 'three';
import type { Vec3 } from '../../core/geometry';
import { createGlowTexture } from './glow-texture';

export interface GlowProps {
  color: string;
  /** World size across. */
  size: number;
  position?: Vec3;
  opacity?: number;
  ref?: Ref<Sprite>;
}

/** A soft additive halo that always faces the camera: the light of a lantern, a window, a heart. */
export function Glow({ color, size, position = [0, 0, 0], opacity = 1, ref }: GlowProps) {
  const texture = useMemo(() => createGlowTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite ref={ref} position={[...position]} scale={[size, size, 1]} renderOrder={4}>
      <spriteMaterial
        map={texture}
        color={color}
        opacity={opacity}
        transparent
        blending={AdditiveBlending}
        depthWrite={false}
        fog={false}
        toneMapped={false}
      />
    </sprite>
  );
}
