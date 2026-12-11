import { useMemo, useState, useSyncExternalStore } from 'react';
import { t } from '../../../i18n';
import { usePrefersReducedMotion } from '../../../lib/hooks';
import { aspectOf, useElementSize } from '../../../lib/use-element-size';
import { useStableByKey } from '../../../lib/use-stable';
import { projectToPercent } from '../core/camera-fit';
import { CameraRig } from '../core/CameraRig';
import { SceneCanvas } from '../core/SceneCanvas';
import type { SceneProps } from '../scene-manager';
import { Lights } from '../scenery/Lights';
import { ArenaBackdrop } from './ArenaBackdrop';
import { fitArenaCamera, GRINCH_TOP } from './arena-layout';
import { battleCaption } from './battle';
import { BossCaption } from './BossCaption';
import { DamagePops } from './DamagePops';
import { GrinchActor } from './GrinchActor';
import { Projectiles } from './Projectiles';
import { Squad } from './Squad';

const NIGHT = '#0f2346';

/**
 * The boss arena: the ten reindeer in an arc facing the Grinch, who stands in front of his cave. When a question is
 * revealed each team that was right throws a bauble — the strength meter drops as they land, and if it runs out he
 * topples. The SERVER decides every result; this scene only plays out what the published view says (`BattleDirector`).
 */
export default function BossScene({ view, paused, battle, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const size = useElementSize(container);
  const aspect = Math.round(aspectOf(size, 1.5) * 1000) / 1000;
  const camera = useMemo(() => fitArenaCamera(aspect), [aspect]);
  const anchor = useMemo(() => projectToPercent(camera, aspect, GRINCH_TOP), [camera, aspect]);

  const snapshot = useSyncExternalStore(battle.subscribe, battle.getSnapshot);
  const { plan } = snapshot;
  const shownHp = plan ? snapshot.displayedHp : view.boss.hp;

  const ordered = [...view.teams].sort((a, b) => a.teamNo - b.teamNo);
  const teams = useStableByKey(
    ordered,
    ordered.map((team) => `${team.id}:${team.color}:${team.emoji}`).join('|'),
  );

  // Beaten before this round, or beaten for good: lying down. While a round plays out, the fall is part of the show.
  const down = plan ? plan.hpStart === 0 : view.boss.hp === 0;
  const animate = !paused && !reducedMotion;

  return (
    <div ref={setContainer} className="relative size-full">
      <SceneCanvas
        label={t('display.boss.arena')}
        animate={animate}
        background={NIGHT}
        fog={{ color: NIGHT, near: 22, far: 58 }}
        camera={{ position: camera.position, fov: camera.fov }}
        onReady={onReady}
        onContextLost={onContextLost}
      >
        <CameraRig plan={camera} />
        <Lights />
        <ArenaBackdrop animate={animate} />
        <Squad
          teams={teams}
          plan={plan}
          director={battle}
          animate={!paused}
          still={reducedMotion}
        />
        <GrinchActor
          plan={plan}
          director={battle}
          down={down}
          gloat={view.flow.phase === 'boss_intro'}
          slump={false}
          animate={!paused}
          still={reducedMotion}
        />
        <Projectiles teams={teams} plan={plan} director={battle} />
      </SceneCanvas>
      <DamagePops plan={plan} landed={snapshot.landed} round={snapshot.round} anchor={anchor} />
      <BossCaption text={battleCaption(view, shownHp)} />
    </div>
  );
}
