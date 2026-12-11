import type { Vec3 } from '../../../cinematics/track';
import type { EndingDirection } from '../choreography/ending';
import { burstSpark, glitterSpark, SPARKS_PER_BURST, type SparkState } from '../props/sparks';

/** The colours of the glints round the heart, in turn. */
const GLITTER_COLORS = ['#ffd1e0', '#fff2a8', '#ffffff'] as const;

/** What a spark field of the ending calls for every spark, every frame: write the spark into `out`, answer with its colour. */
export type SparkWriter = (index: number, time: number, out: SparkState) => string;

/** The fireworks: one field holds every burst, `SPARKS_PER_BURST` sparks each, each burst its own colour. */
export function fireworkWriter(direction: Pick<EndingDirection, 'bursts'>): SparkWriter {
  return (index, time, out) => {
    const burst = direction.bursts[Math.floor(index / SPARKS_PER_BURST)];
    if (!burst) {
      out.light = 0;
      return '#ffffff';
    }
    burstSpark(burst, index % SPARKS_PER_BURST, time, out);
    return burst.color;
  };
}

/** The glitter round the heart: every glint shares the heart's place at this moment, found once per frame, not once per glint. */
export function glitterWriter(direction: Pick<EndingDirection, 'glitter'>): SparkWriter {
  let cachedTime = Number.NaN;
  let centre: Vec3 = [0, 0, 0];
  let spread = 1;
  return (index, time, out) => {
    if (time !== cachedTime) {
      cachedTime = time;
      centre = direction.glitter.centre(time);
      spread = direction.glitter.spread(time);
    }
    glitterSpark(centre, spread, index, time, direction.glitter.window, out);
    return GLITTER_COLORS[index % GLITTER_COLORS.length] ?? '#ffffff';
  };
}
