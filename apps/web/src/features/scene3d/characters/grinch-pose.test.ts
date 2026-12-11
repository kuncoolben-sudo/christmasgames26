import { describe, expect, it } from 'vitest';
import { grinchPose, grinchTransform } from './grinch-pose';

describe('the Grinch pose', () => {
  it('stands upright when nothing is happening', () => {
    const t = grinchTransform(grinchPose());
    expect(t.bodyTiltX).toBeCloseTo(0, 1);
    expect(t.bodyY).toBeLessThan(0.05);
    expect(t.flash).toBe(0);
  });

  it('flashes and squashes when hit', () => {
    const t = grinchTransform(grinchPose({ hit: 1 }));
    expect(t.flash).toBe(1);
    expect(t.bodyScale[1]).toBeLessThan(1);
    expect(t.bodyScale[0]).toBeGreaterThan(1);
  });

  it('lies down on his back when beaten, and his weight rests on the snow', () => {
    const t = grinchTransform(grinchPose({ down: 1 }));
    expect(t.bodyTiltX).toBeCloseTo(-1.5, 1);
    expect(t.bodyY).toBeGreaterThan(0.7);
  });

  it('slumps forward when worn out', () => {
    const t = grinchTransform(grinchPose({ slump: 1 }));
    expect(t.bodyTiltX).toBeGreaterThan(0.1);
    expect(t.headTiltX).toBeGreaterThan(0.3);
  });

  it('throws the arms up and out when gloating (the two arms mirror each other)', () => {
    const t = grinchTransform(grinchPose({ gloat: 1 }));
    // Out is away from the body: negative for the left arm (x < 0), positive for the right one.
    expect(t.armLeftZ).toBeLessThan(-2);
    expect(t.armRightZ).toBeGreaterThan(2);
  });

  it('lets the arms hang a little away from the body when relaxed, never across it', () => {
    const t = grinchTransform(grinchPose());
    expect(t.armLeftZ).toBeLessThan(0);
    expect(t.armLeftZ).toBeGreaterThan(-0.4);
    expect(t.armRightZ).toBeGreaterThan(0);
    expect(t.armRightZ).toBeLessThan(0.4);
  });

  it('flops the arms out to the sides when he is down', () => {
    const t = grinchTransform(grinchPose({ down: 1 }));
    expect(t.armLeftZ).toBeLessThan(-1);
    expect(t.armRightZ).toBeGreaterThan(1);
  });

  it('keeps the arms mirrored whatever he is doing', () => {
    for (const pose of [
      grinchPose({ idle: 0 }),
      grinchPose({ gloat: 0.6, hit: 0.5 }),
      grinchPose({ slump: 1 }),
      grinchPose({ down: 0.5 }),
    ]) {
      const t = grinchTransform(pose);
      // The tiny breathing sway is out of step between the arms; the rest is symmetrical.
      expect(Math.abs(t.armLeftZ + t.armRightZ)).toBeLessThan(0.11);
    }
  });
});

describe('the Grinch pose, for the story', () => {
  it('shows the scowling face unless told otherwise', () => {
    expect(grinchPose().mood).toBe('scheming');
    expect(grinchPose({ mood: 'smile' }).mood).toBe('smile');
  });

  it('leans forward on request, but not once he is lying down', () => {
    expect(grinchTransform(grinchPose({ lean: 0.3 })).bodyTiltX).toBeCloseTo(0.3, 1);
    const down = grinchTransform(grinchPose({ down: 1, lean: 0.3 }));
    const flat = grinchTransform(grinchPose({ down: 1 }));
    expect(down.bodyTiltX).toBeCloseTo(flat.bodyTiltX, 6);
  });

  it('lifts the whole body for a hop', () => {
    const still = grinchTransform(grinchPose());
    const hop = grinchTransform(grinchPose({ lift: 0.6 }));
    expect(hop.bodyY - still.bodyY).toBeCloseTo(0.6, 6);
  });

  it('raises each arm forward on its own', () => {
    const t = grinchTransform(grinchPose({ armRightX: -2.2 }));
    expect(t.armRightX).toBe(-2.2);
    expect(t.armLeftX).toBe(0);
  });
});
