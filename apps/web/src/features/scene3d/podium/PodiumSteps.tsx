import { useEffect, useMemo } from 'react';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { useToonKit } from '../core/toon-kit';
import { createNumeralTexture } from './numeral-texture';
import type { PodiumPlace, PodiumStep } from './podium-layout';

/** Gold, silver and bronze: the same three as the medals on the name plates (`race/medals.ts`). */
const STEP_COLOR: Readonly<Record<PodiumPlace, string>> = {
  1: '#ffd23f',
  2: '#c2ccdb',
  3: '#e3a05a',
};

function Step({ step, rounding }: { step: PodiumStep; rounding: number }) {
  const kit = useToonKit();
  const geometry = useMemo(
    () => new RoundedBoxGeometry(step.width, step.height, step.depth, 3, rounding),
    [step.width, step.height, step.depth, rounding],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  const numeral = useMemo(() => createNumeralTexture(step.place), [step.place]);
  useEffect(() => () => numeral.dispose(), [numeral]);
  const size = Math.min(1.15, step.height * 0.62);
  return (
    <group position={[step.x, step.height / 2, 0]}>
      <mesh geometry={geometry} material={kit.toon(STEP_COLOR[step.place])} />
      <mesh geometry={geometry} material={kit.outline(0.05)} />
      <mesh position={[0, 0, step.depth / 2 + 0.02]}>
        <planeGeometry args={[size, size]} />
        <meshBasicMaterial map={numeral} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}

/**
 * The podium steps: blocks in gold, silver and bronze, each with its place number on the front. `rounding` is the radius
 * of their edges (game 1's are soft, game 2's nearly square).
 */
export function PodiumSteps({
  steps,
  rounding = 0.16,
}: {
  steps: readonly PodiumStep[];
  rounding?: number;
}) {
  return (
    <group>
      {steps.map((step) => (
        <Step key={step.place} step={step} rounding={rounding} />
      ))}
    </group>
  );
}
