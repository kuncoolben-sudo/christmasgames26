import {
  type BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Vec3 = readonly [number, number, number];

/** One piece of a model: a primitive, where it sits and what colour it is. */
export interface Part {
  geometry: BufferGeometry;
  /** CSS colour, painted into the piece's vertices. */
  color: string;
  position?: Vec3;
  /** Euler angles (XYZ order) in radians. */
  rotation?: Vec3;
  scale?: Vec3;
}

/**
 * Builds one model out of many primitives: every piece is moved into place, painted with its own colour (as vertex
 * colours) and merged into a SINGLE geometry. A reindeer with thirty pieces then costs one draw call instead of thirty,
 * and the toon outline (a second draw of the same geometry) stays cheap too.
 *
 * Only positions, normals and colours are kept, so pieces from different primitives always merge.
 */
export function mergeParts(parts: readonly Part[]): BufferGeometry {
  const pieces = parts.map((part) => {
    const geometry = part.geometry.clone();
    geometry.deleteAttribute('uv');
    geometry.applyMatrix4(
      new Matrix4().compose(
        new Vector3(...(part.position ?? [0, 0, 0])),
        new Quaternion().setFromEuler(new Euler(...(part.rotation ?? [0, 0, 0]), 'XYZ')),
        new Vector3(...(part.scale ?? [1, 1, 1])),
      ),
    );
    const paint = new Color(part.color);
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) paint.toArray(colors, i * 3);
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    part.geometry.dispose();
    return geometry;
  });
  const merged = mergeGeometries(pieces, false);
  for (const piece of pieces) piece.dispose();
  if (!merged) throw new Error('mergeParts: the pieces do not share the same attributes');
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
