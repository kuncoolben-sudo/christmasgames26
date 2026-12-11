import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CanvasTexture, type Points } from 'three';
import { seeded } from './random';

export interface SnowfallProps {
  /** Move the flakes. When `false` they hang in the air (reduced motion, paused). */
  animate: boolean;
  count?: number;
  /** Box the flakes fall in: width (x), depth (z), and the heights where they appear and land. */
  area?: { width: number; depth: number; centerZ: number; top: number; bottom: number };
  size?: number;
  seed?: number;
}

const DEFAULT_AREA = { width: 34, depth: 20, centerZ: -2, top: 11, bottom: -1 } as const;

function createFlakeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 30);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.6, 'rgba(255,255,255,0.9)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
}

/** Falling snow: one `Points` object, moved on the CPU (a few hundred flakes cost nothing). */
export function Snowfall({
  animate,
  count = 160,
  area = DEFAULT_AREA,
  size = 0.22,
  seed = 1225,
}: SnowfallProps) {
  const points = useRef<Points>(null);
  const sprite = useMemo(() => createFlakeTexture(), []);
  useEffect(() => () => sprite.dispose(), [sprite]);

  const { positions, speeds } = useMemo(() => {
    const random = seeded(seed);
    const p = new Float32Array(count * 3);
    const s = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      p[i * 3] = (random() - 0.5) * area.width;
      p[i * 3 + 1] = area.bottom + random() * (area.top - area.bottom);
      p[i * 3 + 2] = area.centerZ + (random() - 0.5) * area.depth;
      s[i] = 0.4 + random() * 0.6;
    }
    return { positions: p, speeds: s };
  }, [area, count, seed]);

  useFrame((_, delta) => {
    const geometry = points.current?.geometry;
    if (!animate || !geometry) return;
    const attribute = geometry.getAttribute('position');
    const array = attribute.array;
    if (!(array instanceof Float32Array)) return;
    for (let i = 0; i < count; i += 1) {
      const y = (array[i * 3 + 1] ?? 0) - Math.min(delta, 0.1) * (speeds[i] ?? 0.5);
      array[i * 3 + 1] = y < area.bottom ? area.top : y;
    }
    attribute.needsUpdate = true;
  });

  return (
    <points ref={points} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={sprite}
        size={size}
        color="#ffffff"
        transparent
        depthWrite={false}
        sizeAttenuation
        fog={false}
      />
    </points>
  );
}
