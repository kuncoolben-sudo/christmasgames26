import { useCallback, useMemo, useRef } from 'react';
import type { Mesh, ShaderMaterial } from 'three';
import { useStageFrame } from '../stage/stage-time';

const VERTEX = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAGMENT =
  'uniform float uDark; void main() { gl_FragColor = vec4(0.02, 0.035, 0.08, uDark); }';

/**
 * The dip to black between two shots: one full-screen quad drawn last, with no depth, whose opacity follows the film. It is
 * part of the picture (so a screenshot of the canvas shows it) and costs one draw call.
 */
export function Veil({ dark }: { dark: (time: number) => number }) {
  const meshRef = useRef<Mesh>(null);
  const materialRef = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uDark: { value: 0 } }), []);
  const apply = useCallback(
    (time: number) => {
      const level = dark(time);
      const material = materialRef.current;
      if (material) material.uniforms.uDark = { value: level };
      if (meshRef.current) meshRef.current.visible = level > 0.002;
    },
    [dark],
  );
  useStageFrame(apply);
  return (
    <mesh ref={meshRef} frustumCulled={false} renderOrder={1000} visible={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        vertexShader={VERTEX}
        fragmentShader={FRAGMENT}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

export type VeilMaterial = ShaderMaterial;
