import { useMemo, useState, useSyncExternalStore } from 'react';
import { textFor } from '../../../i18n/game-text';
import { usePrefersReducedMotion } from '../../../lib/hooks';
import { aspectOf, useElementSize } from '../../../lib/use-element-size';
import { useStableByKey } from '../../../lib/use-stable';
import { projectToPercent } from '../core/camera-fit';
import { CameraRig } from '../core/CameraRig';
import { SceneCanvas } from '../core/SceneCanvas';
import type { SceneProps } from '../scene-manager';
import { Lights } from '../scenery/Lights';
import { fitArenaCamera } from './arena-layout';
import { battleCaption } from './battle';
import { BOSS_WORLDS } from './boss-worlds';
import { BossCaption } from './BossCaption';
import { DamagePops } from './DamagePops';
import { Projectiles } from './Projectiles';
import { Squad } from './Squad';

/**
 * The boss arena: the ten teams in an arc facing the boss — game 1's reindeer and the Grinch in front of his cave, game 2's
 * block characters and Gloomy over the town square's pool (`boss-worlds.tsx`). When a question is revealed each team that
 * was right throws (a bauble, a firework) — the strength meter drops as they land, and if it runs out the boss is beaten.
 * The SERVER decides every result; this scene only plays out what the published view says (`BattleDirector`).
 */
export default function BossScene({ view, paused, battle, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const size = useElementSize(container);
  const aspect = Math.round(aspectOf(size, 1.5) * 1000) / 1000;
  const camera = useMemo(() => fitArenaCamera(aspect), [aspect]);
  const world = BOSS_WORLDS[view.game];
  const { Backdrop, Boss } = world;
  const anchor = useMemo(
    () => projectToPercent(camera, aspect, world.top),
    [camera, aspect, world.top],
  );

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
        label={textFor(view.game)('display.boss.arena')}
        animate={animate}
        background={world.night}
        fog={{ color: world.night, near: 22, far: 58 }}
        camera={{ position: camera.position, fov: camera.fov }}
        onReady={onReady}
        onContextLost={onContextLost}
      >
        <CameraRig plan={camera} />
        <Lights />
        <Backdrop animate={animate} />
        <Squad
          teams={teams}
          plan={plan}
          director={battle}
          animate={!paused}
          still={reducedMotion}
          Racer={world.Racer}
        />
        <Boss
          plan={plan}
          director={battle}
          down={down}
          gloat={view.flow.phase === 'boss_intro'}
          hp={view.boss.hp}
          animate={!paused}
          still={reducedMotion}
        />
        <Projectiles
          teams={teams}
          plan={plan}
          director={battle}
          look={world.look}
          target={world.target}
        />
      </SceneCanvas>
      <DamagePops plan={plan} landed={snapshot.landed} round={snapshot.round} anchor={anchor} />
      <BossCaption text={battleCaption(view, shownHp)} />
    </div>
  );
}
