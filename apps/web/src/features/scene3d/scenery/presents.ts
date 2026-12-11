import { BoxGeometry, TorusGeometry, type BufferGeometry } from 'three';
import { mergeParts, type Part, type Vec3 } from '../core/geometry';

export const PRESENT_COLORS = [
  '#d3122f',
  '#1a8f46',
  '#2f6fe0',
  '#8d3fd1',
  '#f08a1c',
  '#e83e8c',
] as const;
const RIBBON = '#ffc61a';

/** One wrapped present: a box, two ribbon bands and a bow. `base` is the middle of its bottom. */
function present(base: Vec3, size: Vec3, color: string, turn = 0): Part[] {
  const [w, h, d] = size;
  const [x, y, z] = base;
  const band = 0.16 * Math.min(w, d);
  return [
    {
      geometry: new BoxGeometry(w, h, d),
      color,
      position: [x, y + h / 2, z],
      rotation: [0, turn, 0],
    },
    {
      geometry: new BoxGeometry(band, h * 1.02, d * 1.03),
      color: RIBBON,
      position: [x, y + h / 2, z],
      rotation: [0, turn, 0],
    },
    {
      geometry: new BoxGeometry(w * 1.03, h * 1.02, band),
      color: RIBBON,
      position: [x, y + h / 2, z],
      rotation: [0, turn, 0],
    },
    {
      geometry: new TorusGeometry(band * 1.5, band * 0.5, 6, 10),
      color: RIBBON,
      position: [x, y + h + band * 0.7, z],
      rotation: [Math.PI / 2, 0, turn],
    },
  ];
}

/**
 * The stolen presents: a heap of wrapped boxes in the festive colours, in a shape that reads at a glance — big ones at the
 * bottom, small ones on top. Centred on x/z = 0, standing on y = 0, about 2.2 wide and 1.8 high.
 */
export function buildPresentsPile(): BufferGeometry {
  const c = PRESENT_COLORS;
  return mergeParts([
    ...present([-0.55, 0, 0.1], [0.9, 0.7, 0.8], c[0], 0.12),
    ...present([0.45, 0, 0.0], [0.8, 0.9, 0.85], c[1], -0.2),
    ...present([0.0, 0, 0.62], [0.7, 0.5, 0.6], c[2], 0.3),
    ...present([-0.15, 0.7, 0.05], [0.65, 0.55, 0.62], c[3], -0.25),
    ...present([0.55, 0.9, -0.02], [0.5, 0.45, 0.5], c[4], 0.5),
    ...present([-0.62, 0.7, 0.12], [0.42, 0.4, 0.42], c[5], 0.1),
    ...present([-0.12, 1.25, 0.05], [0.4, 0.34, 0.4], c[0], 0.7),
  ]);
}

/** One wrapped present on its own, standing on y = 0 at the origin: the ones that fly into the sack. */
export function buildPresent(color: string, size: Vec3 = [0.9, 0.7, 0.8]): BufferGeometry {
  return mergeParts(present([0, 0, 0], size, color));
}
