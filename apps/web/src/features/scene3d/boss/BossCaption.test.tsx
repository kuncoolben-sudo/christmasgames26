import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BossCaption } from './BossCaption';

describe('BossCaption', () => {
  it('says the result of the round in words, politely, for everybody in the room', () => {
    render(<BossCaption text="7 hits this round · 30 strength left" />);
    expect(screen.getByRole('status')).toHaveTextContent('7 hits this round · 30 strength left');
  });

  it('shows nothing when there is nothing to say yet', () => {
    const { container } = render(<BossCaption text={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
