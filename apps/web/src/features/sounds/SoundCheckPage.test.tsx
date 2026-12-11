import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CUES, CUE_IDS } from '@reindeer/sound';
import { createMemoryStore } from '../../lib/storage';
import { AudioManager } from '../audio/audio-manager';
import { FakeAudioContext, ManualTimers } from '../audio/testing/fakes';
import { howlerFake as howler } from '../audio/testing/howler-fake';
import SoundCheckPage from './SoundCheckPage';

vi.mock('howler', async () => (await import('../audio/testing/howler-fake')).howlerModule());

function setup() {
  const ctx = new FakeAudioContext();
  howler.ctx = ctx;
  const timers = new ManualTimers();
  const manager = new AudioManager(createMemoryStore(), null, {
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  render(<SoundCheckPage manager={manager} />);
  const row = (id: string) => {
    const found = document.querySelector<HTMLElement>(`[data-cue="${id}"]`);
    if (!found) throw new Error(`no row for ${id}`);
    return within(found);
  };
  const unlock = () => act(async () => void (await manager.unlock()));
  return { manager, timers, row, unlock };
}

beforeEach(() => {
  howler.reset();
});

describe('sound check page', () => {
  it('lists every sound of the game, with what it is and how long it lasts', () => {
    setup();
    const rows = document.querySelectorAll('[data-cue]');
    expect(rows).toHaveLength(CUE_IDS.length);
    for (const id of CUE_IDS) {
      const row = document.querySelector(`[data-cue="${id}"]`);
      expect(row).toHaveTextContent(CUES[id].label);
      expect(row).toHaveTextContent(id);
    }
    expect(screen.getByRole('heading', { name: 'Effects' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Music/ })).toBeInTheDocument();
  });

  it('keeps every Play button disabled, and says why, until sound is turned on', async () => {
    const { row, unlock } = setup();
    expect(screen.getByText('Turn the sound on first.')).toBeInTheDocument();
    expect(row('sfx-lock').getByRole('button', { name: 'Play' })).toBeDisabled();
    expect(row('music-race').getByRole('button', { name: 'Play' })).toBeDisabled();

    await unlock();
    expect(row('sfx-lock').getByRole('button', { name: 'Play' })).toBeEnabled();
    expect(screen.queryByText('Turn the sound on first.')).not.toBeInTheDocument();
  });

  it('plays an effect when asked', async () => {
    const { row, unlock } = setup();
    await unlock();
    await userEvent.click(row('sfx-reveal').getByRole('button', { name: 'Play' }));
    expect(howler.forCue('sfx-reveal')?.played).toBe(1);
    expect(howler.forCue('sfx-lock')?.played).toBe(0);
  });

  it('plays a piece of music, says which is playing, and stops it', async () => {
    const { row, unlock, manager } = setup();
    await unlock();
    await userEvent.click(row('music-boss').getByRole('button', { name: 'Play' }));
    expect(manager.getSnapshot().music).toBe('music-boss');
    expect(row('music-boss').getByRole('status')).toHaveTextContent('Playing now');
    expect(row('music-race').queryByRole('status')).toBeNull();

    await userEvent.click(row('music-race').getByRole('button', { name: 'Play' }));
    expect(row('music-race').getByRole('status')).toBeInTheDocument();
    expect(row('music-boss').queryByRole('status')).toBeNull();

    await userEvent.click(row('music-race').getByRole('button', { name: 'Stop' }));
    expect(manager.getSnapshot().music).toBeNull();
  });

  it('starts and stops an ambience that plays until stopped', async () => {
    const { row, unlock, timers } = setup();
    await unlock();
    await userEvent.click(row('amb-wind').getByRole('button', { name: 'Play' }));
    expect(howler.forCue('amb-wind')?.played).toBe(1);
    expect(row('amb-wind').getByRole('status')).toBeInTheDocument();

    await userEvent.click(row('amb-wind').getByRole('button', { name: 'Stop' }));
    expect(row('amb-wind').queryByRole('status')).toBeNull();
    timers.advance(500);
    expect(howler.forCue('amb-wind')?.stopped).toBe(1);
  });

  it('sets the volume', async () => {
    const { manager, unlock } = setup();
    await unlock();
    const slider = screen.getByRole('slider', { name: /Volume/ });
    fireEvent.change(slider, { target: { value: '0.4' } });
    expect(manager.getSnapshot().volume).toBe(0.4);
    expect(screen.getByText('40 %')).toBeInTheDocument();
  });

  it('disables the buttons while muted, and the music buttons while music is off', async () => {
    const { row, unlock, manager } = setup();
    await unlock();
    act(() => manager.setMusicOn(false));
    expect(row('music-lobby').getByRole('button', { name: 'Play' })).toBeDisabled();
    expect(row('sfx-hit').getByRole('button', { name: 'Play' })).toBeEnabled();
    act(() => manager.setMuted(true));
    expect(row('sfx-hit').getByRole('button', { name: 'Play' })).toBeDisabled();
  });

  it('points at a file that could not be loaded, and counts them', async () => {
    const { row, unlock } = setup();
    await unlock();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    act(() => howler.forCue('sfx-hit')?.emit('loaderror'));
    expect(row('sfx-hit').getByRole('alert')).toHaveTextContent('could not be loaded');
    expect(screen.getByText(/1 sound file\(s\) could not be loaded/)).toBeInTheDocument();
    warn.mockRestore();
  });
});
