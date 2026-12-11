import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { AdditiveBlending, Color, type Points } from 'three';
import { newSpark, type SparkState } from '../props/sparks';
import { createGlowTexture } from './glow-texture';
import { useStageTime } from '../stage/stage-time';

export interface SparkFieldProps {
  /** How many sparks the field can show at most (the points are made once). */
  capacity: number;
  /** World size of one spark at full brightness. */
  size: number;
  /**
   * Writes spark `index` at `time` into `out` and says what colour it is. A dark spark (`light` 0) is an invisible one, so the
   * same field serves a rocket, a burst and a trail. Called for every spark, every frame.
   */
  spark: (index: number, time: number, out: SparkState) => string;
}

/**
 * A cloud of glowing points driven by plain maths: fireworks, the sparkle behind the sleigh, the snow thrown up where it
 * crashes. One draw call however many sparks, additive so overlaps shine, and nothing here knows what the sparks are for.
 */
export function SparkField({ capacity, size, spark }: SparkFieldProps) {
  const now = useStageTime();
  const invalidate = useThree((state) => state.invalidate);
  const points = useRef<Points>(null);
  const texture = useMemo(() => createGlowTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);

  const buffers = useMemo(
    () => ({
      positions: new Float32Array(capacity * 3),
      colors: new Float32Array(capacity * 3),
      scratch: newSpark(),
      paint: new Color(),
    }),
    [capacity],
  );

  const fill = useRef((time: number) => {
    void time;
  });
  useEffect(() => {
    fill.current = (time) => {
      const geometry = points.current?.geometry;
      if (!geometry) return;
      const { positions, colors, scratch, paint } = buffers;
      for (let i = 0; i < capacity; i += 1) {
        const color = spark(i, time, scratch);
        paint.set(color);
        const light = Math.max(0, Math.min(1, scratch.light));
        positions[i * 3] = scratch.x;
        positions[i * 3 + 1] = scratch.y;
        positions[i * 3 + 2] = scratch.z;
        colors[i * 3] = paint.r * light;
        colors[i * 3 + 1] = paint.g * light;
        colors[i * 3 + 2] = paint.b * light;
      }
      geometry.getAttribute('position').needsUpdate = true;
      geometry.getAttribute('color').needsUpdate = true;
    };
    fill.current(now());
    invalidate();
  }, [buffers, capacity, spark, now, invalidate]);

  useFrame(() => fill.current(now()));

  return (
    <points ref={points} frustumCulled={false} renderOrder={5}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[buffers.positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[buffers.colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={texture}
        size={size}
        vertexColors
        transparent
        blending={AdditiveBlending}
        depthWrite={false}
        sizeAttenuation
        fog={false}
        toneMapped={false}
      />
    </points>
  );
}
