import { createContext, useContext } from 'react';
import {
  BackSide,
  DataTexture,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
} from 'three';

/** The dark blue-black of every cartoon outline. */
export const OUTLINE_COLOR = '#0d1530';

/** Four flat brightness bands → the cartoon "cel" look of `MeshToonMaterial`. */
const TONES = new Uint8Array([78, 150, 215, 255]);

/**
 * A toon outline is the model drawn a second time, a little fatter and inside out ("inverted hull"): the fat shell shows
 * only where it sticks out from behind the real surface. Moving every vertex along its own normal keeps the line the
 * same width everywhere on a smooth shape, which scaling the whole mesh would not.
 */
export function createOutlineMaterial(thickness: number, color: string = OUTLINE_COLOR) {
  const material = new MeshBasicMaterial({ color, side: BackSide });
  const offset = thickness.toFixed(4);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `vec3 transformed = position + normalize(normal) * ${offset};`,
    );
  };
  // Two outline materials with different widths are different programs.
  material.customProgramCacheKey = () => `reindeer-outline-${offset}`;
  return material;
}

/**
 * Everything a 3D scene draws with: one shared brightness ramp and a cache of materials, so ten reindeer in ten team
 * colours share a handful of GPU objects instead of building hundreds. One kit belongs to one canvas; the canvas's
 * provider disposes it when the scene goes away.
 */
export class ToonKit {
  readonly gradient: DataTexture;
  private readonly toons = new Map<string, MeshToonMaterial>();
  private readonly basics = new Map<string, MeshBasicMaterial>();
  private readonly outlines = new Map<string, MeshBasicMaterial>();
  private vertexColored: MeshToonMaterial | null = null;

  constructor() {
    this.gradient = new DataTexture(TONES, TONES.length, 1, RedFormat);
    this.gradient.minFilter = NearestFilter;
    this.gradient.magFilter = NearestFilter;
    this.gradient.generateMipmaps = false;
    this.gradient.needsUpdate = true;
  }

  /** A shaded material of one colour. */
  toon(color: string): MeshToonMaterial {
    let material = this.toons.get(color);
    if (!material) {
      material = new MeshToonMaterial({ color, gradientMap: this.gradient });
      this.toons.set(color, material);
    }
    return material;
  }

  /** A shaded material that takes each vertex's own colour (see `mergeParts`). */
  vertex(): MeshToonMaterial {
    this.vertexColored ??= new MeshToonMaterial({ vertexColors: true, gradientMap: this.gradient });
    return this.vertexColored;
  }

  /** A flat, unlit colour (glints, sparkles, damage flashes). */
  flat(color: string, opacity = 1): MeshBasicMaterial {
    const key = `${color}/${opacity}`;
    let material = this.basics.get(key);
    if (!material) {
      material = new MeshBasicMaterial({
        color,
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity >= 1,
      });
      this.basics.set(key, material);
    }
    return material;
  }

  /** The inside-out shell that draws the outline, `thickness` world units wide. */
  outline(thickness: number, color: string = OUTLINE_COLOR): MeshBasicMaterial {
    const key = `${color}/${thickness.toFixed(4)}`;
    let material = this.outlines.get(key);
    if (!material) {
      material = createOutlineMaterial(thickness, color);
      this.outlines.set(key, material);
    }
    return material;
  }

  dispose(): void {
    this.gradient.dispose();
    this.vertexColored?.dispose();
    for (const group of [this.toons, this.basics, this.outlines]) {
      for (const material of group.values()) material.dispose();
      group.clear();
    }
    this.vertexColored = null;
  }
}

export const ToonKitContext = createContext<ToonKit | null>(null);

/** The kit of the canvas this component is drawn in. */
export function useToonKit(): ToonKit {
  const kit = useContext(ToonKitContext);
  if (!kit) throw new Error('useToonKit must be used inside a SceneCanvas');
  return kit;
}
