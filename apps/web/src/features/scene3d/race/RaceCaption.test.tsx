import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RaceCaptionBar } from './RaceCaption';

describe('RaceCaptionBar', () => {
  it('shows nothing when there is nothing to say', () => {
    const { container } = render(
      <RaceCaptionBar caption={{ headline: null, award: null, outcome: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('says who is in front', () => {
    render(
      <RaceCaptionBar caption={{ headline: 'Vixen is in front!', award: null, outcome: null }} />,
    );
    expect(screen.getByTestId('race-headline')).toHaveTextContent('Vixen is in front!');
    expect(screen.queryByTestId('race-award')).not.toBeInTheDocument();
    expect(screen.queryByTestId('race-outcome')).not.toBeInTheDocument();
  });

  it('adds the award of the leg and the outcome of the battle, outcome first', () => {
    const { container } = render(
      <RaceCaptionBar
        caption={{
          headline: 'Vixen is in front!',
          award: 'Boss Buster: Rudolph (5 right)',
          outcome: 'The Grinch is defeated!',
        }}
      />,
    );
    expect(screen.getByTestId('race-outcome')).toHaveTextContent('The Grinch is defeated!');
    expect(screen.getByTestId('race-award')).toHaveTextContent('Boss Buster: Rudolph (5 right)');
    expect(
      Array.from(container.querySelectorAll('p')).map((line) => line.dataset['testid']),
    ).toEqual(['race-outcome', 'race-headline', 'race-award']);
  });

  it('is announced politely, never interrupting', () => {
    const { container } = render(
      <RaceCaptionBar
        caption={{ headline: 'Nobody has left the start yet', award: null, outcome: null }}
      />,
    );
    expect(container.firstElementChild).toHaveAttribute('aria-live', 'polite');
  });

  it('shows the outcome even before anybody is in front', () => {
    render(
      <RaceCaptionBar
        caption={{ headline: null, award: null, outcome: 'The Grinch is worn out!' }}
      />,
    );
    expect(screen.getByTestId('race-outcome')).toBeInTheDocument();
    expect(screen.queryByTestId('race-headline')).not.toBeInTheDocument();
  });
});
