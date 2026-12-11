import { describe, expect, it } from 'vitest';
import { fitCameraToBox, projectedExtent, projectToPercent, type ShownBox } from './camera-fit';

const BOX: ShownBox = { minX: -6, maxX: 6, minY: 0, maxY: 4, minZ: -3, maxZ: 3 };
const OPTIONS = { fov: 34, elevation: (20 * Math.PI) / 180, aimZ: 0, aimY: 1.5 };

describe('fitCameraToBox', () => {
  it.each([0.9, 1.3, 1.78, 3.15])('shows the whole box on a canvas of aspect %s', (aspect) => {
    const plan = fitCameraToBox(BOX, aspect, OPTIONS);
    const extent = projectedExtent(plan, aspect, BOX);
    expect(extent.minX).toBeGreaterThanOrEqual(-1);
    expect(extent.maxX).toBeLessThanOrEqual(1);
    expect(extent.minY).toBeGreaterThanOrEqual(-1);
    expect(extent.maxY).toBeLessThanOrEqual(1);
  });

  it('is as close as it can be: the box touches the free area on one axis', () => {
    const aspect = 1.78;
    const extent = projectedExtent(fitCameraToBox(BOX, aspect, OPTIONS), aspect, BOX);
    const fillsWidth = extent.maxX - extent.minX > 1.8;
    const fillsHeight = extent.maxY - extent.minY > 1.8;
    expect(fillsWidth || fillsHeight).toBe(true);
  });

  it('centres the picture in the canvas', () => {
    const aspect = 1.78;
    const extent = projectedExtent(fitCameraToBox(BOX, aspect, OPTIONS), aspect, BOX);
    expect((extent.minX + extent.maxX) / 2).toBeCloseTo(0, 1);
    expect((extent.minY + extent.maxY) / 2).toBeCloseTo(0, 1);
  });

  it('keeps the strips it is told to leave free for HTML on top of the picture', () => {
    const aspect = 2;
    const plan = fitCameraToBox(BOX, aspect, {
      ...OPTIONS,
      reserve: { left: 0.2, bottom: 0.15 },
    });
    const extent = projectedExtent(plan, aspect, BOX);
    // 0.2 of the width from the left is x = −0.6 … 1 in screen units; 0.15 of the height from the bottom is y = −0.7 … 1.
    expect(extent.minX).toBeGreaterThanOrEqual(-0.6);
    expect(extent.minY).toBeGreaterThanOrEqual(-0.7);
  });

  it('stands further back for a narrower canvas, so the width still fits', () => {
    const wide = fitCameraToBox(BOX, 2.4, OPTIONS);
    const narrow = fitCameraToBox(BOX, 0.9, OPTIONS);
    expect(narrow.position[2]).toBeGreaterThan(wide.position[2]);
  });

  it('looks down from the elevation it was given, along −z', () => {
    const plan = fitCameraToBox(BOX, 1.78, OPTIONS);
    const dy = plan.position[1] - plan.target[1];
    const dz = plan.position[2] - plan.target[2];
    expect(Math.atan2(dy, dz)).toBeCloseTo(OPTIONS.elevation, 6);
    expect(plan.target[2]).toBe(0);
  });
});

describe('projectToPercent', () => {
  it('puts the point the camera looks at in the middle of the canvas', () => {
    const plan = fitCameraToBox(BOX, 1.78, OPTIONS);
    const middle = projectToPercent(plan, 1.78, plan.target);
    expect(middle.x).toBeCloseTo(50, 3);
    expect(middle.y).toBeCloseTo(50, 3);
  });

  it('puts a higher point higher on the canvas (smaller y) and a point to the right further right', () => {
    const plan = fitCameraToBox(BOX, 1.78, OPTIONS);
    const [tx, ty, tz] = plan.target;
    const base = projectToPercent(plan, 1.78, [tx, ty, tz]);
    expect(projectToPercent(plan, 1.78, [tx, ty + 1, tz]).y).toBeLessThan(base.y);
    expect(projectToPercent(plan, 1.78, [tx + 1, ty, tz]).x).toBeGreaterThan(base.x);
  });
});
