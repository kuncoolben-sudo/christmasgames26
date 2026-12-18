import { useMemo, useState } from 'react';
import { textFor } from '../../../i18n/game-text';
import { usePrefersReducedMotion } from '../../../lib/hooks';
import { aspectOf, useElementSize } from '../../../lib/use-element-size';
import { useStableByKey } from '../../../lib/use-stable';
import { CameraRig } from '../core/CameraRig';
import { SceneCanvas } from '../core/SceneCanvas';
import type { SceneProps } from '../scene-manager';
import { Lights } from '../scenery/Lights';
import { Confetti } from './Confetti';
import { podiumAwards } from './podium-awards';
import { PodiumAwards } from './PodiumAwards';
import { PodiumHerd } from './PodiumHerd';
import { fitPodiumCamera, layoutPodium, podiumTeams } from './podium-layout';
import { PodiumRanking } from './PodiumRanking';
import { PodiumSteps } from './PodiumSteps';
import { PODIUM_WORLDS } from './podium-worlds';

/**
 * The final screen: the best three teams on the podium (teams on equal points share a step), everybody else cheering
 * beside it, confetti, and the ranking of all ten teams with the awards in plain HTML — game 1 in the snow by the big
 * tree, game 2 on the town plaza under the fireworks (`podium-worlds.tsx`). It only DRAWS the published result — the
 * places come from the server's race view.
 */
export default function PodiumScene({ view, paused, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const size = useElementSize(container);
  const aspect = Math.round(aspectOf(size, 2) * 1000) / 1000;

  const ranked = podiumTeams(view);
  const teams = useStableByKey(
    ranked,
    ranked
      .map(
        (team) =>
          `${team.teamId}:${team.rank}:${team.score}:${team.name}:${team.color}:${team.emoji}`,
      )
      .join('|'),
  );
  const layout = useMemo(() => layoutPodium(teams), [teams]);
  const camera = useMemo(() => fitPodiumCamera(layout.box, aspect), [layout, aspect]);
  const confettiArea = useMemo(
    () => ({
      width: layout.box.maxX - layout.box.minX + 6,
      depth: 8,
      centerZ: -1,
      top: layout.box.maxY + 3,
      bottom: 0,
    }),
    [layout],
  );
  const animate = !paused && !reducedMotion;
  const world = PODIUM_WORLDS[view.game];
  const { Backdrop } = world;
  const t = textFor(view.game);

  return (
    <div ref={setContainer} className="relative size-full">
      <SceneCanvas
        label={t('display.podium.label')}
        animate={animate}
        background={world.night}
        fog={{ color: world.night, near: 28, far: 80 }}
        camera={{ position: camera.position, fov: camera.fov }}
        onReady={onReady}
        onContextLost={onContextLost}
      >
        <CameraRig plan={camera} />
        <Lights />
        <Backdrop animate={animate} />
        <PodiumSteps steps={layout.steps} rounding={world.stepRounding} />
        <PodiumHerd
          teams={teams}
          layout={layout}
          animate={!paused}
          still={reducedMotion}
          Racer={world.Racer}
        />
        {layout.nobody ? null : <Confetti animate={animate} area={confettiArea} />}
      </SceneCanvas>
      {layout.nobody ? (
        <p
          role="status"
          data-testid="podium-nobody"
          className="clay pointer-events-none absolute top-[5%] right-[25%] left-0 mx-auto w-fit max-w-[70%] bg-white px-[1.6vw] py-[0.6vw] text-center font-display text-hud-md font-bold text-balance text-ink [--edge:var(--color-night-950)]"
        >
          {t('display.podium.nobody')}
        </p>
      ) : null}
      <PodiumAwards lines={podiumAwards(view)} />
      <PodiumRanking teams={teams} nobody={layout.nobody} />
    </div>
  );
}
