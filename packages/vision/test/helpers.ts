import { createEngine, toGray, type Engine, type FrameAnalysis, type ImageDataLike } from '../src';
import {
  cardItem,
  createNodeZxingDecoder,
  evaluate,
  loadRoster,
  phoneCamera,
  renderScene,
  type CameraModel,
  type CardItemOptions,
  type CardPlacement,
  type CardSceneItem,
  type Degradation,
  type Evaluation,
} from '../src/testing';
import type { CardSpec } from '@reindeer/cards';

export const roster: CardSpec[] = loadRoster();
export const camera720: CameraModel = phoneCamera(1280, 720);
export const cameraPortrait: CameraModel = phoneCamera(1080, 1920);

export function team(teamNo: number): CardSpec {
  const spec = roster.find((t) => t.teamNo === teamNo);
  if (!spec) throw new Error(`no team ${teamNo}`);
  return spec;
}

let shared: Engine | null = null;
/** One engine (one WebAssembly instance) for a whole test file. */
export function sharedEngine(): Engine {
  shared ??= createEngine({ primary: createNodeZxingDecoder() });
  return shared;
}

export interface Shot {
  frame: ImageDataLike;
  placed: CardSceneItem;
  analysis: FrameAnalysis;
  result: Evaluation;
}

/** Renders one card as seen by a phone, reads it, and compares with what is really in the frame. */
export async function shoot(
  spec: CardSpec,
  placement: CardPlacement,
  degradation: Degradation = {},
  options: { camera?: CameraModel; item?: CardItemOptions; engine?: Engine } = {},
): Promise<Shot> {
  const camera = options.camera ?? camera720;
  const placed = cardItem(camera, spec, placement, options.item);
  const { frame } = renderScene({
    camera,
    items: [placed.item],
    degradation: { seed: 11, ...degradation },
  });
  const analysis = await (options.engine ?? sharedEngine()).analyze(frame);
  return { frame, placed, analysis, result: evaluate(placed.truth, analysis) };
}

export { toGray };
