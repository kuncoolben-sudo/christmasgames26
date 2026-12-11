import { ExtrudeGeometry, Shape, type BufferGeometry } from 'three';

/** A plump, bevelled heart about 1 unit wide, centred on the origin, facing +z. */
export function buildHeart(): BufferGeometry {
  const heart = new Shape();
  heart.moveTo(0.25, 0.25);
  heart.bezierCurveTo(0.25, 0.25, 0.2, 0, 0, 0);
  heart.bezierCurveTo(-0.3, 0, -0.3, 0.35, -0.3, 0.35);
  heart.bezierCurveTo(-0.3, 0.55, -0.1, 0.77, 0.25, 0.95);
  heart.bezierCurveTo(0.6, 0.77, 0.8, 0.55, 0.8, 0.35);
  heart.bezierCurveTo(0.8, 0.35, 0.8, 0, 0.5, 0);
  heart.bezierCurveTo(0.35, 0, 0.25, 0.25, 0.25, 0.25);
  const geometry = new ExtrudeGeometry(heart, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.08,
    bevelSegments: 4,
    curveSegments: 18,
  });
  geometry.center();
  geometry.rotateZ(Math.PI);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
