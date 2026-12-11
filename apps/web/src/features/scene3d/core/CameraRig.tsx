import { useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import type { CameraPlan } from './camera-fit';

/** Puts the camera where a scene's fit says (and keeps it there when the screen is resized). */
export function CameraRig({ plan }: { plan: CameraPlan }) {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    camera.position.set(...plan.position);
    camera.lookAt(...plan.target);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, plan, invalidate]);
  return null;
}
