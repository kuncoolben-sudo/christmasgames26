import { useCallback } from 'react';
import { useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { verticalFov, type CameraState } from '../choreography/camera';
import { useStageFrame } from './stage-time';

/** Puts the camera where the film says, every frame; the horizontal field of view is turned into the one this canvas needs. */
export function StoryCamera({ camera }: { camera: (time: number) => CameraState }) {
  const get = useThree((state) => state.get);
  const apply = useCallback(
    (time: number) => {
      const { camera: three, size } = get();
      const state = camera(time);
      three.position.set(state.position[0], state.position[1], state.position[2]);
      three.lookAt(state.target[0], state.target[1], state.target[2]);
      const perspective = three as PerspectiveCamera;
      perspective.fov = verticalFov(state.hfov, size.width / Math.max(1, size.height));
      perspective.updateProjectionMatrix();
    },
    [camera, get],
  );
  useStageFrame(apply);
  return null;
}
