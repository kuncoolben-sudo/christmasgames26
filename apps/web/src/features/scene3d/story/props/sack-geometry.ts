import {
  BoxGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { mergeParts, type Part } from '../../core/geometry';

/**
 * The Grinch's big sack, built from primitives: a lumpy burlap bag, cinched at the neck with a rope, with two presents
 * poking out of the top. Centred on x/z = 0, standing on y = 0, about 3.2 high and 2.1 across.
 */
export const SACK_COLORS = {
  burlap: '#b98a52',
  burlapDark: '#9a6f3b',
  rope: '#ecdcae',
} as const;

export const SACK_HEIGHT = 3.2;
/** The middle of the opening: where presents drop in. */
export const SACK_MOUTH_Y = 2.75;

export function buildSack(): BufferGeometry {
  const folds: Part[] = [-0.9, -0.35, 0.3, 0.85].map((angle, index): Part => ({
    geometry: new SphereGeometry(0.5, 8, 6),
    color: SACK_COLORS.burlapDark,
    position: [Math.sin(angle) * 0.95, 1.05 + (index % 2) * 0.25, Math.cos(angle) * 0.86],
    scale: [0.16, 0.75, 0.14],
    rotation: [0, angle, (index % 2 ? 1 : -1) * 0.12],
  }));
  return mergeParts([
    {
      geometry: new SphereGeometry(1, 20, 14),
      color: SACK_COLORS.burlap,
      position: [0, 1.1, 0],
      scale: [1.04, 1.1, 0.95],
    },
    ...folds,
    {
      geometry: new CylinderGeometry(0.46, 0.42, 0.6, 12),
      color: SACK_COLORS.burlap,
      position: [0, 2.3, 0],
    },
    {
      geometry: new TorusGeometry(0.45, 0.07, 6, 16),
      color: SACK_COLORS.rope,
      position: [0, 2.12, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
    {
      geometry: new TorusGeometry(0.52, 0.13, 8, 18),
      color: SACK_COLORS.burlapDark,
      position: [0, 2.62, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
    // Two presents poke out of the top.
    {
      geometry: new BoxGeometry(0.46, 0.46, 0.46),
      color: '#d3122f',
      position: [0.12, 2.9, 0.04],
      rotation: [0.3, 0.5, 0.2],
    },
    {
      geometry: new BoxGeometry(0.4, 0.4, 0.4),
      color: '#2f6fe0',
      position: [-0.18, 2.84, -0.06],
      rotation: [-0.2, 0.2, -0.3],
    },
    {
      geometry: new BoxGeometry(0.1, 0.5, 0.48),
      color: '#ffc61a',
      position: [0.12, 2.9, 0.04],
      rotation: [0.3, 0.5, 0.2],
    },
  ]);
}
