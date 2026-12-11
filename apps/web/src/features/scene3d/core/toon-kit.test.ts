import { BackSide, MeshBasicMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createOutlineMaterial, OUTLINE_COLOR, ToonKit } from './toon-kit';

describe('ToonKit', () => {
  it('shares one material between all the meshes of a colour', () => {
    const kit = new ToonKit();
    expect(kit.toon('#e63946')).toBe(kit.toon('#e63946'));
    expect(kit.toon('#e63946')).not.toBe(kit.toon('#2a9d8f'));
    expect(kit.vertex()).toBe(kit.vertex());
    expect(kit.vertex().vertexColors).toBe(true);
    kit.dispose();
  });

  it('shades with four flat brightness bands, which is what makes it look like a cartoon', () => {
    const kit = new ToonKit();
    expect(kit.gradient.image.width).toBe(4);
    expect(kit.toon('#ffffff').gradientMap).toBe(kit.gradient);
    expect(kit.vertex().gradientMap).toBe(kit.gradient);
    kit.dispose();
  });

  it('makes flat colours opaque by default and see-through only when asked', () => {
    const kit = new ToonKit();
    const solid = kit.flat('#ffffff');
    expect(solid.transparent).toBe(false);
    expect(solid.depthWrite).toBe(true);
    const glass = kit.flat('#ffffff', 0.4);
    expect(glass).not.toBe(solid);
    expect(glass.transparent).toBe(true);
    expect(glass.opacity).toBe(0.4);
    expect(glass.depthWrite).toBe(false);
    expect(kit.flat('#ffffff', 0.4)).toBe(glass);
    kit.dispose();
  });

  it('caches an outline for each width and colour', () => {
    const kit = new ToonKit();
    const thin = kit.outline(0.02);
    expect(kit.outline(0.02)).toBe(thin);
    expect(kit.outline(0.03)).not.toBe(thin);
    expect(kit.outline(0.02, '#ff0000')).not.toBe(thin);
    expect(thin.color.getHexString()).toBe(OUTLINE_COLOR.slice(1));
    kit.dispose();
  });

  it('disposes everything it made, and starts afresh afterwards', () => {
    const kit = new ToonKit();
    const toon = kit.toon('#ffffff');
    const vertex = kit.vertex();
    const flat = kit.flat('#ffffff');
    const outline = kit.outline(0.02);
    const gradient = vi.spyOn(kit.gradient, 'dispose');
    const spies = [toon, vertex, flat, outline].map((material) => vi.spyOn(material, 'dispose'));
    kit.dispose();
    expect(gradient).toHaveBeenCalledTimes(1);
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(kit.toon('#ffffff')).not.toBe(toon);
    expect(kit.vertex()).not.toBe(vertex);
    kit.dispose();
  });
});

describe('createOutlineMaterial', () => {
  it('draws the inside of the shell, so only the rim around the model shows', () => {
    const material = createOutlineMaterial(0.03);
    expect(material).toBeInstanceOf(MeshBasicMaterial);
    expect(material.side).toBe(BackSide);
  });

  it('pushes each vertex out along its own normal, by the width of the line', () => {
    const material = createOutlineMaterial(0.03);
    const shader = { vertexShader: 'void main() {\n#include <begin_vertex>\n}' };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('position + normalize(normal) * 0.0300');
    expect(shader.vertexShader).not.toContain('#include <begin_vertex>');
  });

  it('gives each width its own shader program, so two widths do not share one', () => {
    const thin = createOutlineMaterial(0.02);
    const thick = createOutlineMaterial(0.05);
    expect(thin.customProgramCacheKey()).not.toBe(thick.customProgramCacheKey());
    expect(thin.customProgramCacheKey()).toBe(createOutlineMaterial(0.02).customProgramCacheKey());
  });
});
