import { describe, expect, it, vi } from 'vitest';
import type { StoryAudio } from './director';
import { INTRO_SCRIPT } from './scripts';
import { StoryRunner } from './story-runner';

function fakeAudio() {
  return {
    playCue: vi.fn<StoryAudio['playCue']>(),
    stopCue: vi.fn<StoryAudio['stopCue']>(),
    startMusic: vi.fn<StoryAudio['startMusic']>(),
  };
}

describe('StoryRunner', () => {
  it('has no film until one is entered', () => {
    expect(new StoryRunner().getDirector()).toBeNull();
  });

  it('enters a film, tells the listeners, and keeps the same director until the film changes', () => {
    const runner = new StoryRunner();
    const listener = vi.fn();
    runner.subscribe(listener);
    const director = runner.enter(INTRO_SCRIPT, fakeAudio());
    expect(runner.getDirector()).toBe(director);
    expect(runner.getDirector()).toBe(director);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(director.total).toBe(INTRO_SCRIPT.shots.reduce((sum, shot) => sum + shot.seconds, 0));
  });

  it('ends the film it leaves: the director is disposed and its loops are silenced', () => {
    const runner = new StoryRunner();
    const audio = fakeAudio();
    const director = runner.enter(INTRO_SCRIPT, audio, () => 0);
    director.start();
    director.update();
    expect(audio.playCue).toHaveBeenCalledWith('amb-wind', expect.anything());
    runner.leave();
    expect(runner.getDirector()).toBeNull();
    expect(audio.stopCue).toHaveBeenCalledWith('amb-wind', expect.anything());
  });

  it('a second enter replaces the first film (a development double-mount makes a fresh film)', () => {
    const runner = new StoryRunner();
    const first = runner.enter(INTRO_SCRIPT, fakeAudio());
    runner.leave();
    const second = runner.enter(INTRO_SCRIPT, fakeAudio());
    expect(second).not.toBe(first);
    const third = runner.enter(INTRO_SCRIPT, fakeAudio());
    expect(third).not.toBe(second);
    expect(runner.getDirector()).toBe(third);
  });

  it('stops telling a listener that unsubscribed, and leaving with no film is silent', () => {
    const runner = new StoryRunner();
    const listener = vi.fn();
    const unsubscribe = runner.subscribe(listener);
    runner.leave();
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
    runner.enter(INTRO_SCRIPT, fakeAudio());
    expect(listener).not.toHaveBeenCalled();
  });
});
