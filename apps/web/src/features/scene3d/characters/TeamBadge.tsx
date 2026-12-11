import { useEffect, useMemo } from 'react';
import type { Vec3 } from '../core/geometry';
import { createBadgeTexture } from './badge-texture';

export interface TeamBadgeProps {
  emoji: string;
  color: string;
  position: Vec3;
  /** Edge length of the sign in world units. */
  size?: number;
}

/** The team's round emoji sign, a sprite that always faces the camera and is never hidden behind another reindeer. */
export function TeamBadge({ emoji, color, position, size = 0.62 }: TeamBadgeProps) {
  const texture = useMemo(() => createBadgeTexture(emoji, color), [emoji, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={[...position]} scale={[size, size, 1]} renderOrder={20}>
      <spriteMaterial map={texture} transparent depthTest={false} toneMapped={false} />
    </sprite>
  );
}
