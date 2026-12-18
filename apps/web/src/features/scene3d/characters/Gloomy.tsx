import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { BoxGeometry, Color, Object3D, type Group, type InstancedMesh, type Mesh } from 'three';
import { useToonKit } from '../core/toon-kit';
import { seeded } from '../scenery/random';
import {
  buildGloomyFace,
  cloudBlocks,
  GLOOMY_COLORS,
  GLOOMY_MOODS,
  GLOOMY_RIG,
  type GloomyMood,
} from './gloomy-geometry';
import {
  blockState,
  flyingBlock,
  gloomyTransform,
  RAIN_DROPS,
  raindrop,
  removableCount,
  rainbowColor,
  type GloomyPose,
} from './gloomy-pose';

/** The outline around each block is this wide (world units). */
const OUTLINE = 0.035;
/** How pale he gets at full brightness: his grey mixed this far towards white. */
const PALE = new Color('#f4f7ff');

export interface GloomyHandle {
  /** Gloomy as a whole: place it in the scene (its origin is on the ground below him). */
  readonly root: Group | null;
  /** Poses the cloud, its blocks, the face and the rain. Cheap enough to call every frame. */
  apply(pose: GloomyPose): void;
}

interface GloomyModel {
  blocks: ReturnType<typeof cloudBlocks>;
  removable: number;
  faces: Record<GloomyMood, ReturnType<typeof buildGloomyFace>>;
  box: BoxGeometry;
  /** Where each raindrop falls, across and deep (−1 … 1). */
  spots: readonly (readonly [number, number])[];
  /** Each block's rainbow colour, by its height. */
  rainbow: readonly Color[];
}

let shared: GloomyModel | undefined;
function gloomyModel(): GloomyModel {
  if (!shared) {
    const blocks = cloudBlocks();
    const random = seeded(99);
    shared = {
      blocks,
      removable: removableCount(blocks),
      faces: Object.fromEntries(
        GLOOMY_MOODS.map((mood) => [mood, buildGloomyFace(mood)]),
      ) as Record<GloomyMood, ReturnType<typeof buildGloomyFace>>,
      box: new BoxGeometry(1, 1, 1),
      spots: Array.from(
        { length: RAIN_DROPS },
        () => [random() * 2 - 1, random() * 2 - 1] as const,
      ),
      rainbow: blocks.map((block) => new Color(rainbowColor(block.position[1]))),
    };
  }
  return shared;
}

/**
 * Gloomy, game 2's boss (docs/GDD_NEW_YEAR.md §2): a cloud of grey blocks with a face. The blocks are ONE instanced mesh
 * (plus one for their outlines), so knocking them off one by one costs nothing extra; the raindrops are another.
 */
export function Gloomy({ ref }: { ref?: Ref<GloomyHandle> }) {
  const kit = useToonKit();
  const model = useMemo(() => gloomyModel(), []);
  const root = useRef<Group>(null);
  const cloud = useRef<Group>(null);
  const blocks = useRef<InstancedMesh>(null);
  const outlines = useRef<InstancedMesh>(null);
  const drops = useRef<InstancedMesh>(null);
  const faces = useRef<Partial<Record<GloomyMood, Mesh | null>>>({});
  // The colours last painted (brightness and rainbow, rounded): the blocks are repainted only when these change.
  const shownPaint = useRef('');

  // Paint each block its grey once, unless a pose has already painted them (a scene may pose him before this runs, and its
  // colours must stay); `apply` repaints only when the brightness or the rainbow changes.
  useEffect(() => {
    const mesh = blocks.current;
    if (!mesh || shownPaint.current !== '') return;
    const color = new Color();
    model.blocks.forEach((block, index) => mesh.setColorAt(index, color.set(block.color)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [model]);

  useImperativeHandle(ref, () => {
    const dummy = new Object3D();
    const color = new Color();
    return {
      get root() {
        return root.current;
      },
      apply(pose) {
        const move = gloomyTransform(pose);
        const group = cloud.current;
        if (group) {
          group.position.set(...move.center);
          group.rotation.set(move.tiltX, 0, move.tiltZ);
          group.scale.set(...move.scale);
        }
        const solid = blocks.current;
        const shell = outlines.current;
        model.blocks.forEach((block, rank) => {
          const state = blockState(rank, model.removable, pose);
          let size = block.size;
          dummy.rotation.set(0, 0, 0);
          if (state.kind === 'gone') {
            size = 0;
            dummy.position.set(...block.position);
          } else if (state.kind === 'flying') {
            const flight = flyingBlock(block.position, state.progress);
            dummy.position.set(...flight.position);
            dummy.rotation.set(flight.spin, flight.spin * 0.7, 0);
            size *= flight.scale;
          } else {
            dummy.position.set(...block.position);
          }
          dummy.scale.setScalar(Math.max(size, 1e-4));
          dummy.updateMatrix();
          solid?.setMatrixAt(rank, dummy.matrix);
          dummy.scale.setScalar(size > 0 ? size + OUTLINE * 2 : 1e-4);
          dummy.updateMatrix();
          shell?.setMatrixAt(rank, dummy.matrix);
        });
        if (solid) solid.instanceMatrix.needsUpdate = true;
        if (shell) shell.instanceMatrix.needsUpdate = true;

        const bright = Math.round(Math.min(1, Math.max(0, pose.bright)) * 40) / 40;
        const rainbow = Math.round(Math.min(1, Math.max(0, pose.rainbow)) * 40) / 40;
        const paint = `${bright}/${rainbow}`;
        if (solid && paint !== shownPaint.current) {
          shownPaint.current = paint;
          model.blocks.forEach((block, index) => {
            color.set(block.color).lerp(PALE, bright);
            if (rainbow > 0) color.lerp(model.rainbow[index] ?? PALE, rainbow);
            solid.setColorAt(index, color);
          });
          if (solid.instanceColor) solid.instanceColor.needsUpdate = true;
        }

        for (const mood of GLOOMY_MOODS) {
          const face = faces.current[mood];
          if (face) face.visible = mood === pose.mood;
        }

        const rain = drops.current;
        if (rain) {
          model.spots.forEach((spot, index) => {
            const at = raindrop(
              index,
              spot,
              pose,
              move.center[1],
              GLOOMY_RIG.halfWidth * 0.75 * pose.puff,
            );
            dummy.rotation.set(0, 0, 0);
            if (at) {
              dummy.position.set(...at);
              dummy.scale.set(1, 1, 1);
            } else {
              dummy.position.set(0, -10, 0);
              dummy.scale.setScalar(1e-4);
            }
            dummy.updateMatrix();
            rain.setMatrixAt(index, dummy.matrix);
          });
          rain.instanceMatrix.needsUpdate = true;
        }
      },
    };
  }, [model]);

  return (
    <group ref={root}>
      <group ref={cloud} position={[0, GLOOMY_RIG.floatY, 0]}>
        <instancedMesh
          ref={blocks}
          args={[model.box, undefined, model.blocks.length]}
          material={kit.toon('#ffffff')}
          frustumCulled={false}
        />
        <instancedMesh
          ref={outlines}
          args={[model.box, undefined, model.blocks.length]}
          material={kit.outline(0)}
          frustumCulled={false}
        />
        {GLOOMY_MOODS.map((mood) => (
          <mesh
            key={mood}
            ref={(node) => {
              faces.current[mood] = node;
            }}
            geometry={model.faces[mood]}
            material={kit.vertex()}
            visible={mood === 'grumpy'}
          />
        ))}
      </group>
      <instancedMesh
        ref={drops}
        args={[undefined, undefined, RAIN_DROPS]}
        material={kit.flat(GLOOMY_COLORS.drop)}
        frustumCulled={false}
      >
        <boxGeometry args={[0.07, 0.34, 0.07]} />
      </instancedMesh>
    </group>
  );
}
