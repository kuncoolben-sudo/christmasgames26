import { useSyncExternalStore } from 'react';
import { audioManager, type AudioManager, type AudioState } from './audio-manager';

/** Live audio state (unlocked / muted / volume) of the shared `AudioManager`. */
export function useAudioState(manager: AudioManager = audioManager): AudioState {
  return useSyncExternalStore(manager.subscribe, manager.getSnapshot);
}
