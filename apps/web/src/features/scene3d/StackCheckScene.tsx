import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import {
  CanvasTexture,
  DataTexture,
  NearestFilter,
  RedFormat,
  type Group,
  type Points,
} from 'three';
import { t } from '../../i18n';
import { usePrefersReducedMotion } from '../../lib/hooks';
import type { SceneProps } from './scene-manager';

/**
 * STACK-VERIFICATION SCENE — a documented placeholder, NOT the game's art (docs/ARCHITECTURE.md §9).
 *
 * It exists to prove, on real classroom hardware, that the whole 3D stack works end to end: React Three Fiber, the
 * three.js toon (cel-shading) pipeline, lighting, per-frame animation, reduced-motion handling and the WebGL fallback.
 * Everything here is procedural primitives; the modelled characters, rigs, race track and boss arena arrive in
 * Phases 4 and 5.
 */

const COLORS = {
  sky: '#0a1a33',
  snow: '#ffffff',
  hill: '#eaf2fb',
  pine: '#15803d',
  pineLight: '#1f9d52',
  trunk: '#7b4a2a',
  gift: '#c8102e',
  ribbon: '#ffd23f',
} as const;

const GROUND_Y = -1.7;

/** Four flat brightness bands → the cartoon "cel" look of MeshToonMaterial. */
function createToonGradient(): DataTexture {
  const tones = new Uint8Array([70, 150, 215, 255]);
  const texture = new DataTexture(tones, tones.length, 1, RedFormat);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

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

/** Deterministic PRNG so the snow field is identical on every load (and render stays pure). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FLAKE_COUNT = 140;
const SNOW_TOP = 9;
const SNOW_BOTTOM = -2;
const { SNOW_POSITIONS, SNOW_SPEEDS } = (() => {
  const random = seeded(1225);
  const positions = new Float32Array(FLAKE_COUNT * 3);
  const speeds = new Float32Array(FLAKE_COUNT);
  for (let i = 0; i < FLAKE_COUNT; i += 1) {
    positions[i * 3] = (random() - 0.5) * 20;
    positions[i * 3 + 1] = SNOW_BOTTOM + random() * (SNOW_TOP - SNOW_BOTTOM);
    positions[i * 3 + 2] = (random() - 0.5) * 14 - 2;
    speeds[i] = 0.4 + random() * 0.6;
  }
  return { SNOW_POSITIONS: positions, SNOW_SPEEDS: speeds };
})();

const HILLS = [
  { position: [-5.5, GROUND_Y - 0.2, -4] as const, scale: [5, 1.5, 3.2] as const },
  { position: [6, GROUND_Y - 0.3, -5.5] as const, scale: [6, 2, 3.6] as const },
  { position: [0, GROUND_Y - 0.5, -9] as const, scale: [10, 2.4, 3] as const },
];

const TREES = [
  { x: -6.5, z: -2.5, scale: 1.1 },
  { x: -4.2, z: -5, scale: 0.8 },
  { x: 5.2, z: -3, scale: 1 },
  { x: 7.4, z: -5.5, scale: 1.25 },
  { x: 3.2, z: -7, scale: 0.7 },
] as const;

function Hills({ gradient }: { gradient: DataTexture }) {
  return (
    <>
      <mesh position={[0, GROUND_Y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[18, 64]} />
        <meshToonMaterial color={COLORS.hill} gradientMap={gradient} />
      </mesh>
      {HILLS.map((hill) => (
        <mesh key={hill.position.join(',')} position={[...hill.position]} scale={[...hill.scale]}>
          <sphereGeometry args={[1, 32, 16]} />
          <meshToonMaterial color={COLORS.snow} gradientMap={gradient} />
        </mesh>
      ))}
    </>
  );
}

function Tree({
  x,
  z,
  scale,
  gradient,
}: {
  x: number;
  z: number;
  scale: number;
  gradient: DataTexture;
}) {
  return (
    <group position={[x, GROUND_Y, z]} scale={scale}>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.18, 0.22, 0.6, 10]} />
        <meshToonMaterial color={COLORS.trunk} gradientMap={gradient} />
      </mesh>
      {[0, 1, 2].map((tier) => (
        <mesh key={tier} position={[0, 0.95 + tier * 0.7, 0]}>
          <coneGeometry args={[1.1 - tier * 0.28, 1.2, 14]} />
          <meshToonMaterial
            color={tier % 2 === 0 ? COLORS.pine : COLORS.pineLight}
            gradientMap={gradient}
          />
        </mesh>
      ))}
      <mesh position={[0, 2.95, 0]}>
        <coneGeometry args={[0.32, 0.5, 14]} />
        <meshToonMaterial color={COLORS.snow} gradientMap={gradient} />
      </mesh>
    </group>
  );
}

function Gift({ animate, gradient }: { animate: boolean; gradient: DataTexture }) {
  const group = useRef<Group>(null);
  useFrame((state, delta) => {
    const gift = group.current;
    if (!animate || !gift) return;
    gift.rotation.y += delta * 0.6;
    gift.position.y = 0.1 + Math.sin(state.clock.elapsedTime * 1.6) * 0.12;
  });
  return (
    <group ref={group} position={[0, 0.1, 0]}>
      <mesh>
        <boxGeometry args={[1.8, 1.5, 1.8]} />
        <meshToonMaterial color={COLORS.gift} gradientMap={gradient} />
      </mesh>
      <mesh>
        <boxGeometry args={[0.32, 1.56, 1.86]} />
        <meshToonMaterial color={COLORS.ribbon} gradientMap={gradient} />
      </mesh>
      <mesh>
        <boxGeometry args={[1.86, 1.56, 0.32]} />
        <meshToonMaterial color={COLORS.ribbon} gradientMap={gradient} />
      </mesh>
      <mesh position={[-0.28, 0.98, 0]} rotation={[0, 0, 0.5]}>
        <torusGeometry args={[0.3, 0.1, 12, 24]} />
        <meshToonMaterial color={COLORS.ribbon} gradientMap={gradient} />
      </mesh>
      <mesh position={[0.28, 0.98, 0]} rotation={[0, 0, -0.5]}>
        <torusGeometry args={[0.3, 0.1, 12, 24]} />
        <meshToonMaterial color={COLORS.ribbon} gradientMap={gradient} />
      </mesh>
    </group>
  );
}

function Snowfall({ animate }: { animate: boolean }) {
  const points = useRef<Points>(null);
  const sprite = useMemo(() => createFlakeTexture(), []);
  useEffect(() => () => sprite.dispose(), [sprite]);

  useFrame((_, delta) => {
    const geometry = points.current?.geometry;
    if (!animate || !geometry) return;
    const attribute = geometry.getAttribute('position');
    const array = attribute.array;
    if (!(array instanceof Float32Array)) return;
    for (let i = 0; i < FLAKE_COUNT; i += 1) {
      const y = (array[i * 3 + 1] ?? 0) - delta * (SNOW_SPEEDS[i] ?? 0.5);
      array[i * 3 + 1] = y < SNOW_BOTTOM ? SNOW_TOP : y;
    }
    attribute.needsUpdate = true;
  });

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[SNOW_POSITIONS, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={sprite}
        size={0.2}
        color="#ffffff"
        transparent
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

export default function StackCheckScene({ paused, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  const animate = !reducedMotion && !paused;
  const gradient = useMemo(() => createToonGradient(), []);
  useEffect(() => () => gradient.dispose(), [gradient]);

  return (
    <div role="img" aria-label={t('display.scene.label')} className="size-full">
      <Canvas
        // A still scene costs (almost) nothing: render on demand when motion is off or the game is paused.
        frameloop={animate ? 'always' : 'demand'}
        dpr={[1, 1.75]}
        camera={{ position: [0, 1.6, 8.5], fov: 42 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          const element = gl.domElement;
          element.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            onContextLost(true);
          });
          element.addEventListener('webglcontextrestored', () => onContextLost(false));
          onReady();
        }}
      >
        <color attach="background" args={[COLORS.sky]} />
        <fog attach="fog" args={[COLORS.sky, 14, 30]} />
        <hemisphereLight args={['#bcd9ff', '#1a2a4a', 1.1]} />
        <directionalLight position={[5, 8, 6]} intensity={2.4} color="#fff4d6" />
        <Hills gradient={gradient} />
        {TREES.map((tree) => (
          <Tree key={`${tree.x},${tree.z}`} {...tree} gradient={gradient} />
        ))}
        <Gift animate={animate} gradient={gradient} />
        <Snowfall animate={animate} />
      </Canvas>
    </div>
  );
}
