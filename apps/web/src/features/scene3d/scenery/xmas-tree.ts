import { ConeGeometry, CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three';
import { mergeParts, type Part } from '../core/geometry';
import { seeded } from './random';

/** A big decorated Christmas tree, standing on y = 0, about 8 high, centred on x/z = 0. */
export const XMAS_TREE_HEIGHT = 8.1;

const TIERS = [
  { base: 1.1, radius: 2.4, height: 2.6, color: '#14803f' },
  { base: 2.8, radius: 1.95, height: 2.3, color: '#1b9a4d' },
  { base: 4.2, radius: 1.45, height: 2.0, color: '#14803f' },
  { base: 5.4, radius: 0.95, height: 1.7, color: '#1b9a4d' },
] as const;

const BAUBLE_COLORS = ['#ff4d6d', '#ffd23f', '#4cc9f0', '#ffffff', '#ff9f1c', '#b388ff'] as const;
const GOLD = '#ffd23f';

/** The tree: trunk, four green tiers, baubles on every tier and a gold star on top — one merged, vertex-coloured model. */
export function buildXmasTree(seed = 24): BufferGeometry {
  const random = seeded(seed);
  const parts: Part[] = [
    {
      geometry: new CylinderGeometry(0.34, 0.44, 1.3, 10),
      color: '#7b4a2a',
      position: [0, 0.65, 0],
    },
  ];
  for (const tier of TIERS) {
    parts.push({
      geometry: new ConeGeometry(tier.radius, tier.height, 16, 1, true),
      color: tier.color,
      position: [0, tier.base + tier.height / 2, 0],
    });
  }
  // Baubles hang on the surface of each tier, a few per tier, spread round it.
  TIERS.forEach((tier, index) => {
    const count = 8 - index;
    for (let i = 0; i < count; i += 1) {
      const angle = ((i + random() * 0.7) / count) * Math.PI * 2;
      const along = 0.18 + random() * 0.5;
      const reach = tier.radius * (1 - along) + 0.05;
      parts.push({
        geometry: new SphereGeometry(0.17, 10, 8),
        color: BAUBLE_COLORS[(i + index * 2) % BAUBLE_COLORS.length] ?? GOLD,
        position: [
          Math.sin(angle) * reach,
          tier.base + along * tier.height,
          Math.cos(angle) * reach,
        ],
      });
    }
  });
  // The star: a ball with five spikes, facing the class.
  const top = TIERS[TIERS.length - 1];
  const starY = top ? top.base + top.height + 0.12 : XMAS_TREE_HEIGHT - 0.5;
  parts.push({ geometry: new SphereGeometry(0.2, 10, 8), color: GOLD, position: [0, starY, 0] });
  for (let spike = 0; spike < 5; spike += 1) {
    const angle = (spike / 5) * Math.PI * 2;
    parts.push({
      geometry: new ConeGeometry(0.13, 0.55, 8),
      color: GOLD,
      position: [Math.sin(angle) * 0.34, starY + Math.cos(angle) * 0.34, 0],
      rotation: [0, 0, -angle],
    });
  }
  return mergeParts(parts);
}
