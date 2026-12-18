import { useMemo, useState } from 'react';
import { RACE_TRACK_LENGTH } from '@reindeer/shared';
import { t } from '../../../i18n';
import { textFor } from '../../../i18n/game-text';
import { usePrefersReducedMotion } from '../../../lib/hooks';
import { aspectOf, useElementSize } from '../../../lib/use-element-size';
import { useStableByKey } from '../../../lib/use-stable';
import { CameraRig } from '../core/CameraRig';
import { SceneCanvas } from '../core/SceneCanvas';
import type { SceneProps } from '../scene-manager';
import { Lights } from '../scenery/Lights';
import { Herd } from './Herd';
import { buildLanes, herdKey } from './lanes';
import { raceCaption } from './race-caption';
import { RaceCaptionBar } from './RaceCaption';
import { RACE_WORLDS } from './race-worlds';
import { RacePlates } from './RacePlates';
import { fitTrackCamera, plateColumn, PLATES_WIDTH_PERCENT } from './track-layout';
import { Track } from './Track';

/**
 * The race screen: ten lanes climbing a hill, the ten teams running from where they were to where the answers have carried
 * them, and the boss at the finish — game 1: reindeer on a snowy track to the Grinch's lair; game 2: block characters on a
 * road through the town to the clock tower (`race-worlds.tsx`). The 3D canvas draws the world; the team name plates, the
 * "who is in front" caption and the text alternative are plain HTML over it.
 *
 * It only DRAWS the published race (`view.race`): nothing here decides who is where.
 */
export default function RaceScene({ view, paused, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const size = useElementSize(container);
  const aspect = Math.round(aspectOf(size, 2) * 1000) / 1000;
  const camera = useMemo(() => fitTrackCamera(aspect), [aspect]);
  const plates = useMemo(() => plateColumn(), []);

  const racing = view.race.runningLeg !== null;
  const allLanes = buildLanes(view);
  const lanes = useStableByKey(allLanes, herdKey(view.race.runningLeg, allLanes));
  const caption = raceCaption(view);
  // After the battle the boss's state is final; before it he gloats.
  const battleOver = view.flow.phase === 'boss_result';
  const world = RACE_WORLDS[view.game];
  const { Backdrop, Finish } = world;

  return (
    <div ref={setContainer} className="relative size-full">
      <SceneCanvas
        label={textFor(view.game)('display.race.label')}
        animate={!reducedMotion && !paused}
        background={world.night}
        fog={{ color: world.night, near: 26, far: 74 }}
        camera={{ position: camera.position, fov: camera.fov }}
        onReady={onReady}
        onContextLost={onContextLost}
      >
        <CameraRig plan={camera} />
        <Lights />
        <Backdrop animate={!reducedMotion && !paused} />
        <Track trackStyle={world.trackStyle} />
        <Finish battleOver={battleOver} hp={view.boss.hp} animate={!paused} still={reducedMotion} />
        <Herd
          lanes={lanes}
          racing={racing}
          animate={!paused}
          still={reducedMotion}
          Racer={world.Racer}
          yaw={world.runnerYaw}
        />
      </SceneCanvas>
      <RacePlates
        lanes={allLanes}
        rows={plates.rows}
        pitch={plates.pitch}
        canvasHeight={size.height}
        widthPercent={PLATES_WIDTH_PERCENT}
      />
      <RaceCaptionBar caption={caption} />
      <ol className="sr-only" aria-label={t('display.race.standings')}>
        {[...allLanes]
          .sort((a, b) => a.rank - b.rank || a.teamNo - b.teamNo)
          .map((lane) => (
            <li key={lane.teamId}>
              {t('display.race.standing', {
                rank: lane.rank,
                name: lane.name,
                position: lane.to,
                length: RACE_TRACK_LENGTH,
              })}
            </li>
          ))}
      </ol>
    </div>
  );
}
