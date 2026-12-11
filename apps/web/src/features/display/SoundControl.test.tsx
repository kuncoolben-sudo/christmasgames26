import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../../lib/storage';
import { AudioManager } from '../audio/audio-manager';
import { FakeAudioContext, ManualTimers } from '../audio/testing/fakes';
import { howlerFake as howler } from '../audio/testing/howler-fake';
import { SoundControl } from './SoundControl';

vi.mock('howler', async () => (await import('../audio/testing/howler-fake')).howlerModule());

function setup() {
  const ctx = new FakeAudioContext();
  howler.ctx = ctx;
  const timers = new ManualTimers();
  const manager = new AudioManager(createMemoryStore(), null, timers);
  const screenRoot = render(<SoundControl manager={manager} />);
  const root = () => screenRoot.container.firstElementChild as HTMLElement;
  return { manager, ctx, root };
}

beforeEach(() => {
  howler.reset();
});

describe('SoundControl', () => {
  it('shows one big button until sound is enabled, and nothing else', () => {
    const { root } = setup();
    expect(screen.getByRole('button', { name: 'Enable sound' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mute' })).not.toBeInTheDocument();
    expect(root()).toHaveAttribute('data-sound', 'off');
    expect(root()).toHaveAttribute('data-music', 'none');
    expect(root()).toHaveAttribute('data-sound-errors', '0');
  });

  it('enables sound and plays the test jingle on the click, then offers the controls', async () => {
    const { ctx, root } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Enable sound' }));
    expect(ctx.notes).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop music' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Test sound' })).toBeInTheDocument();
    expect(root()).toHaveAttribute('data-sound', 'on');
  });

  it('says which music is playing, for the browser tests', async () => {
    const { manager, root } = setup();
    manager.startMusic('music-lobby'); // wanted before sound is on: starts at the click
    await userEvent.click(screen.getByRole('button', { name: 'Enable sound' }));
    expect(root()).toHaveAttribute('data-music', 'music-lobby');
    act(() => manager.startMusic('music-quiz'));
    expect(root()).toHaveAttribute('data-music', 'music-quiz');
  });

  it('switches the music off and on without touching the rest of the sound', async () => {
    const { manager } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Enable sound' }));
    manager.startMusic('music-race');

    await userEvent.click(screen.getByRole('button', { name: 'Stop music' }));
    expect(manager.getSnapshot()).toMatchObject({ musicOn: false, music: null, muted: false });
    const turnedOff = screen.getByRole('button', { name: 'Play music' });
    expect(turnedOff).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(turnedOff);
    expect(manager.getSnapshot()).toMatchObject({ musicOn: true, music: 'music-race' });
  });

  it('mutes everything, and the music switch waits while muted', async () => {
    const { manager, root } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Enable sound' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(manager.getSnapshot().muted).toBe(true);
    expect(root()).toHaveAttribute('data-sound', 'muted');
    expect(screen.getByRole('button', { name: 'Unmute' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Stop music' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Test sound' })).toBeDisabled();
  });

  it('counts files that failed to load', async () => {
    const { root } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Enable sound' }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    act(() => howler.forCue('sfx-hit')?.emit('loaderror'));
    expect(root()).toHaveAttribute('data-sound-errors', '1');
    warn.mockRestore();
  });
});
