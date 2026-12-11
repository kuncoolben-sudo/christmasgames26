import { useCallback, useRef } from 'react';
import type { DirectionalLight, HemisphereLight } from 'three';
import { Color } from 'three';
import { useStageFrame } from '../stage/stage-time';

const SKY = new Color('#bcd9ff');
const SKY_DIM = new Color('#5d78a8');
const GROUND = new Color('#27406e');
const GROUND_DIM = new Color('#141f3a');

/**
 * The night light of every scene (a cool fill, a warm moon-key, a faint blue rim) that the story can turn down: `dim` 0 is the
 * normal night, 1 is the bluest, darkest moment of the sad shot.
 */
export function StoryLights({ dim }: { dim: (time: number) => number }) {
  const hemisphere = useRef<HemisphereLight>(null);
  const key = useRef<DirectionalLight>(null);
  const rim = useRef<DirectionalLight>(null);
  const apply = useCallback(
    (time: number) => {
      const level = Math.min(1, Math.max(0, dim(time)));
      if (hemisphere.current) {
        hemisphere.current.intensity = 1.15 * (1 - 0.45 * level);
        hemisphere.current.color.copy(SKY).lerp(SKY_DIM, level);
        hemisphere.current.groundColor.copy(GROUND).lerp(GROUND_DIM, level);
      }
      if (key.current) key.current.intensity = 2.3 * (1 - 0.6 * level);
      if (rim.current) rim.current.intensity = 0.6 * (1 - 0.3 * level);
    },
    [dim],
  );
  useStageFrame(apply);
  return (
    <>
      <hemisphereLight ref={hemisphere} args={['#bcd9ff', '#27406e', 1.15]} />
      <directionalLight ref={key} position={[7, 13, 9]} intensity={2.3} color="#fff1d0" />
      <directionalLight ref={rim} position={[-9, 6, -7]} intensity={0.6} color="#7fb2ff" />
    </>
  );
}
