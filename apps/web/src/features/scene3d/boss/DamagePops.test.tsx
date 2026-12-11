import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { planRound, type BattlePlan } from './battle';
import { DamagePops } from './DamagePops';
import { popSlot } from './pop-slot';

/** The plan the battle director would make for a round in which `hits` teams were right, starting from full strength. */
function plan(hits: number): BattlePlan {
  return planRound(
    { key: 'round-1', hitTeamIds: Array.from({ length: hits }, (_, index) => `team-${index + 1}`) },
    100,
    100 - 10 * hits,
    100,
  );
}

describe('DamagePops', () => {
  it('shows nothing when no round is being played', () => {
    const { container } = render(
      <DamagePops plan={null} landed={0} round={1} anchor={{ x: 50, y: 30 }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows one "Hit! −10" for every blow that has landed, and none for the ones still in the air', () => {
    render(<DamagePops plan={plan(5)} landed={3} round={1} anchor={{ x: 50, y: 30 }} />);
    const pops = screen.getAllByTestId('damage-pop');
    expect(pops).toHaveLength(3);
    for (const pop of pops) expect(pop).toHaveTextContent('Hit! −10');
  });

  it('keeps the numbers out of the accessibility tree (the caption says it in words)', () => {
    const { container } = render(
      <DamagePops plan={plan(2)} landed={2} round={1} anchor={{ x: 50, y: 30 }} />,
    );
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('lets each number rise from its own place around the anchor', () => {
    render(<DamagePops plan={plan(4)} landed={4} round={1} anchor={{ x: 50, y: 30 }} />);
    const pops = screen.getAllByTestId('damage-pop');
    pops.forEach((pop, index) => {
      const { dx, dy } = popSlot(index);
      expect(pop.style.left).toBe(`${50 + dx}%`);
      expect(pop.style.top).toBe(`${30 + dy}%`);
    });
    expect(new Set(pops.map((pop) => pop.style.left)).size).toBe(4);
  });

  it('starts new numbers for a new round', () => {
    const { rerender } = render(
      <DamagePops plan={plan(2)} landed={2} round={1} anchor={{ x: 50, y: 30 }} />,
    );
    const first = screen.getAllByTestId('damage-pop');
    rerender(<DamagePops plan={plan(2)} landed={2} round={2} anchor={{ x: 50, y: 30 }} />);
    const second = screen.getAllByTestId('damage-pop');
    expect(second).toHaveLength(2);
    // A new round is new elements, so the CSS animation plays again instead of staying at its end.
    expect(second[0]).not.toBe(first[0]);
  });
});
