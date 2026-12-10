import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ANGLE_BY_OPTION,
  readOrientation,
  teamsFileSchema,
  type OptionKey,
} from '@reindeer/shared';
import {
  CARD_MM,
  cardShapes,
  MODULE_MM,
  QR_MODULES,
  SEAM_MM,
  SYMBOL_CENTER_MM,
  moduleToMm,
  renderInkRaster,
  type CardSpec,
  type QrMatrix,
} from '@reindeer/cards';
import {
  distanceForModulePx,
  invertHomography,
  planeToImage,
  projectQuad,
  type CameraModel,
} from './camera';
import { buildMipRaster, type MipRaster } from './raster';
import type { SceneItem } from './render';
import { applyHomography } from '../geometry';
import { estimatePose } from '../pose';
import type { Point, Quad } from '../types';

/** The ten team cards of `content/teams.json`, as the card artwork needs them. */
export function loadRoster(): CardSpec[] {
  const path = fileURLToPath(new URL('../../../../content/teams.json', import.meta.url));
  const parsed = teamsFileSchema.parse(JSON.parse(readFileSync(path, 'utf8')) as unknown);
  return parsed.teams.map((t) => ({
    teamNo: t.teamNo,
    cardCode: t.cardCode,
    name: t.name,
    emoji: t.emoji,
    color: t.color,
  }));
}

const rasterCache = new Map<string, MipRaster>();

/** The ink model of a card as a mip pyramid, built once per team and reused (it takes about a second). */
export function cardRaster(spec: CardSpec): MipRaster {
  const key = `${spec.cardCode}|${spec.name}|${spec.color}`;
  let raster = rasterCache.get(key);
  if (!raster) {
    raster = buildMipRaster(renderInkRaster(spec, 3));
    rasterCache.set(key, raster);
  }
  return raster;
}

function rotateMatrix(matrix: QrMatrix, quarterTurns: number): QrMatrix {
  let rows = matrix.rows;
  for (let t = 0; t < ((quarterTurns % 4) + 4) % 4; t += 1) {
    const n = matrix.size;
    // 90° clockwise: new[y][x] = old[n - 1 - x][y]
    rows = Array.from({ length: n }, (_, y) =>
      Array.from({ length: n }, (_, x) => rows[n - 1 - x]?.[y] ?? false),
    );
  }
  return { size: matrix.size, rows };
}

/**
 * A card that was put together wrongly: the QR symbol is turned by `quarterTurns` relative to the rest of the artwork
 * (the letters, the dots), as when the QR sticker is pasted on sideways. The symbol still decodes; reading the letter
 * from it alone would be wrong, which is exactly what the marker cross-check exists to catch.
 */
export function misassembledCardRaster(spec: CardSpec, quarterTurns: number): MipRaster {
  const shapes = cardShapes(spec).map((s) =>
    s.kind === 'qr' ? { ...s, matrix: rotateMatrix(s.matrix, quarterTurns) } : s,
  );
  return buildMipRaster(renderInkRaster(spec, 3, shapes));
}

/** How a card is held in front of the camera. */
export interface CardPlacement {
  /** Image pixels per QR module at the middle of the symbol — the distance, in the unit that matters for decoding. */
  moduleSizePx: number;
  /**
   * How the student has turned the card about its own normal, degrees clockwise: the letter they chose is the one
   * whose `ANGLE_BY_OPTION` this is near. This — not the phone's roll — decides the right answer.
   */
  spinDeg: number;
  /** Tilt of the card away from facing the camera. */
  yawDeg?: number;
  pitchDeg?: number;
  /** Roll of the phone about its optical axis (not held level). The scanner does not compensate for it. */
  cameraRollDeg?: number;
  /** Where the middle of the QR symbol appears; defaults to the middle of the frame. */
  centerPx?: Point;
}

/** What is really in the frame — what the engine should find. */
export interface CardTruth {
  cardCode: string;
  /** The letter a person looking at the card would call it (null when it is between two letters). */
  option: OptionKey | null;
  spinDeg: number;
  /**
   * The angle a perfect measurement of this image would give: the engine's own pose estimate applied to the exact
   * projected corners. It differs from `spinDeg` by the phone's roll and by what tilt does to the apparent angle.
   */
  imageAngleDeg: number;
  /** The QR symbol's four corners in the image, in the symbol's own order. */
  quad: Quad;
  center: Point;
  moduleSizePx: number;
}

export interface CardSceneItem {
  item: SceneItem;
  truth: CardTruth;
}

/** Degrees → the letter a person would call it, with the same tolerance the scanner promises. */
export function letterForSpin(spinDeg: number): OptionKey | null {
  const reading = readOrientation(spinDeg);
  return reading.status === 'ok' ? reading.option : null;
}

export function spinForOption(option: OptionKey): number {
  return ANGLE_BY_OPTION[option];
}

export interface CardItemOptions {
  /** Width (mm) of the gap left where the four sheets meet; 0 = none. Default 0. */
  seamGapMm?: number;
  /** Grey level seen through the gap (the board behind the paper). Default 150. */
  seamShade?: number;
  /** Use this picture instead of the ink model (for example a raster of the printed PDF). */
  raster?: MipRaster;
}

export function cardItem(
  camera: CameraModel,
  spec: CardSpec,
  placement: CardPlacement,
  options: CardItemOptions = {},
): CardSceneItem {
  const raster = options.raster ?? cardRaster(spec);
  const centerPx = placement.centerPx ?? { x: camera.width / 2, y: camera.height / 2 };
  const pose = {
    distanceMm: distanceForModulePx(camera, MODULE_MM, placement.moduleSizePx),
    spinDeg: placement.spinDeg,
    rollDeg: placement.cameraRollDeg ?? 0,
    yawDeg: placement.yawDeg ?? 0,
    pitchDeg: placement.pitchDeg ?? 0,
    centerPx,
  };
  const pivotMm = { x: SYMBOL_CENTER_MM.x, y: SYMBOL_CENTER_MM.y };
  const item: SceneItem = { raster, pose, pivotMm };
  if (options.seamGapMm && options.seamGapMm > 0) {
    item.seam = {
      gapMm: options.seamGapMm,
      shade: options.seamShade ?? 150,
      atMm: { x: SEAM_MM.x, y: SEAM_MM.y },
    };
  }
  const h = planeToImage(camera, pose, pivotMm);
  const corner = (mx: number, my: number): Point => moduleToMm({ x: mx, y: my });
  const quad = projectQuad(h, [
    corner(0, 0),
    corner(QR_MODULES, 0),
    corner(QR_MODULES, QR_MODULES),
    corner(0, QR_MODULES),
  ]);
  return {
    item,
    truth: {
      cardCode: spec.cardCode,
      option: letterForSpin(placement.spinDeg),
      spinDeg: placement.spinDeg,
      imageAngleDeg: estimatePose(quad)?.angleDeg ?? Number.NaN,
      quad,
      center: applyHomography(h, SYMBOL_CENTER_MM),
      moduleSizePx: placement.moduleSizePx,
    },
  };
}

/** The image position of a point given in card millimetres (for tests that look at a particular spot). */
export function cardPointInImage(camera: CameraModel, placed: CardSceneItem, mm: Point): Point {
  const h = planeToImage(camera, placed.item.pose, placed.item.pivotMm);
  return applyHomography(h, mm);
}

/** Card millimetres of an image position (the inverse of `cardPointInImage`). */
export function imagePointOnCard(camera: CameraModel, placed: CardSceneItem, px: Point): Point {
  const h = planeToImage(camera, placed.item.pose, placed.item.pivotMm);
  return applyHomography(invertHomography(h), px);
}

export { CARD_MM };
