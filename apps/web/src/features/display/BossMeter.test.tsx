import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BossMeter } from './BossMeter';

describe('BossMeter', () => {
  it('shows the published strength, in the bar and in words', () => {
    render(<BossMeter boss={{ hp: 70, maxHp: 100 }} />);
    const meter = screen.getByRole('meter', { name: "Grinch's strength" });
    expect(meter).toHaveAttribute('aria-valuenow', '70');
    expect(meter).toHaveAttribute('aria-valuemax', '100');
    expect(screen.getByText('70 / 100')).toBeInTheDocument();
  });

  it('shows the strength the battle has reached instead, while the baubles are still landing', () => {
    render(<BossMeter boss={{ hp: 30, maxHp: 100 }} shownHp={60} />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '60');
    expect(screen.getByText('60 / 100')).toBeInTheDocument();
    expect(screen.queryByText('30 / 100')).not.toBeInTheDocument();
  });

  it('sizes the bar by the strength shown, empty at zero', () => {
    const { container, rerender } = render(<BossMeter boss={{ hp: 0, maxHp: 100 }} shownHp={40} />);
    const bar = () => container.querySelector<HTMLElement>('[role="meter"] > div');
    expect(bar()?.style.width).toBe('40%');
    rerender(<BossMeter boss={{ hp: 0, maxHp: 100 }} shownHp={0} />);
    expect(bar()?.style.width).toBe('0%');
  });

  it('copes with a boss that has no strength to measure', () => {
    const { container } = render(<BossMeter boss={{ hp: 0, maxHp: 0 }} />);
    expect(container.querySelector<HTMLElement>('[role="meter"] > div')?.style.width).toBe('0%');
  });
});
