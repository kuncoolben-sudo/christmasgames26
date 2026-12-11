import { useMemo } from 'react';
import { seeded } from './random';

/** A night sky: a scatter of gold and white stars on a far dome, and the moon with its halo. */
export function Sky({
  moon = [-14, 15, -30] as const,
}: {
  moon?: readonly [number, number, number];
}) {
  const stars = useMemo(() => {
    const random = seeded(2024);
    const count = 260;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const azimuth = (random() - 0.5) * Math.PI * 1.15;
      const elevation = 0.12 + random() * 0.85;
      const radius = 55;
      positions[i * 3] = Math.sin(azimuth) * Math.cos(elevation) * radius;
      positions[i * 3 + 1] = Math.sin(elevation) * radius * 0.8 + 4;
      positions[i * 3 + 2] = -Math.cos(azimuth) * Math.cos(elevation) * radius;
    }
    return positions;
  }, []);

  return (
    <group>
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[stars, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#ffe9a8"
          size={0.55}
          sizeAttenuation
          fog={false}
          toneMapped={false}
        />
      </points>
      <group position={[...moon]}>
        <mesh>
          <sphereGeometry args={[2.6, 24, 16]} />
          <meshBasicMaterial color="#fffbe8" fog={false} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, -0.4]}>
          <circleGeometry args={[4.6, 32]} />
          <meshBasicMaterial
            color="#a9c7ff"
            transparent
            opacity={0.18}
            fog={false}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
}
