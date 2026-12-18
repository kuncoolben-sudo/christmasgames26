import { useMemo, type Ref } from 'react';
import { BlockFigure, type FigureGeometries, type FigureHandle } from './BlockBuddy';
import {
  buildTockArm,
  buildTockBody,
  buildTockHead,
  buildTockLeg,
  buildTockWatchArm,
} from './grandpa-tock-geometry';

let shared: FigureGeometries | undefined;
function tockGeometries(): FigureGeometries {
  shared ??= {
    body: buildTockBody(),
    head: buildTockHead(),
    arm: buildTockArm(),
    armRight: buildTockWatchArm(),
    leg: buildTockLeg(),
  };
  return shared;
}

/**
 * Grandpa Tock, the keeper of the clock tower (game 2's story): a block figure on the teams' skeleton, posed through
 * `FigureHandle.applyMove(tockTransform(pose))` (the films) or `apply` like any racer.
 */
export function GrandpaTock({ ref }: { ref?: Ref<FigureHandle> }) {
  const geometries = useMemo(() => tockGeometries(), []);
  return <BlockFigure geometries={geometries} color="#ffffff" emoji="" badge={false} ref={ref} />;
}
