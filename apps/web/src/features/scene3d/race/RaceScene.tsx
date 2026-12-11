import { useMemo, useState } from 'react';
import { RACE_TRACK_LENGTH } from '@reindeer/shared';
import { t } from '../../../i18n';
import { usePrefersReducedMotion } from '../../../lib/hooks';
import { aspectOf, useElementSize } from '../../../lib/use-element-size';
import { useStableByKey } from '../../../lib/use-stable';
import { CameraRig } from '../core/CameraRig';
import { SceneCanvas } from '../core/SceneCanvas';
import type { SceneProps } from '../scene-manager';
import { Lights } from '../scenery/Lights';
import { Herd } from './Herd';
import { Lair } from './Lair';
import { LairGrinch } from './LairGrinch';
import { buildLanes, herdKey } from './lanes';
import { raceCaption } from './race-caption';
import { RaceBackdrop } from './RaceBackdrop';
import { RaceCaptionBar } from './RaceCaption';
import { RacePlates } from './RacePlates';
import { fitTrackCamera, plateColumn, PLATES_WIDTH_PERCENT } from './track-layout';
import { Track } from './Track';

const NIGHT = '#10264d';

/**
 * The race screen: ten lanes climbing a snowy hill, the ten reindeer running from where they were to where the answers
 * have carried them, and the Grinch's lair at the finish. The 3D canvas draws the world; the team name plates, the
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
  // After the battle the Grinch's state is final; before it he gloats.
  const battleOver = view.flow.phase === 'boss_result';

  return (
    <div ref={setContainer} className="relative size-full">
      <SceneCanvas
        label={t('display.race.label')}
        animate={!reducedMotion && !paused}
        background={NIGHT}
        fog={{ color: NIGHT, near: 26, far: 74 }}
        camera={{ position: camera.position, fov: camera.fov }}
        onReady={onReady}
        onContextLost={onContextLost}
      >
        <CameraRig plan={camera} />
        <Lights />
        <RaceBackdrop animate={!reducedMotion && !paused} />
        <Track />
        <Lair>
          <LairGrinch
            down={battleOver && view.boss.hp === 0}
            slump={battleOver && view.boss.hp > 0}
            gloat={!battleOver}
            animate={!paused}
            still={reducedMotion}
          />
        </Lair>
        <Herd lanes={lanes} racing={racing} animate={!paused} still={reducedMotion} />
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
