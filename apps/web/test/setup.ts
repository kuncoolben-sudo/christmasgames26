import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * Global test environment. jsdom is missing a few browser APIs the app relies on; they are stubbed here once, in the
 * most boring way possible, so individual tests only override what they actually exercise.
 */

// `window.matchMedia` (reduced-motion, hover queries). Tests that care replace it with `mockMatchMedia`.
function installMatchMedia(): void {
  if (typeof window.matchMedia === 'function') return;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

// `<dialog>.showModal()` / `.close()` (ConfirmDialog). Older jsdom builds have no implementation.
function installDialog(): void {
  if (typeof HTMLDialogElement === 'undefined') return;
  const proto = HTMLDialogElement.prototype;
  if (typeof proto.showModal !== 'function') {
    proto.showModal = function showModal(this: HTMLDialogElement): void {
      this.setAttribute('open', '');
    };
  }
  if (typeof proto.close !== 'function') {
    proto.close = function close(this: HTMLDialogElement): void {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
}

// `<video>` / `<audio>` playback: jsdom plays nothing and its `play()` returns no promise. A stand-in that says it played, so a
// component that starts a video can be rendered; a test that cares what the video did replaces these on its element.
function installMediaPlayback(): void {
  if (typeof HTMLMediaElement === 'undefined') return;
  const proto = HTMLMediaElement.prototype;
  proto.play = function play(): Promise<void> {
    return Promise.resolve();
  };
  proto.pause = function pause(): void {
    return undefined;
  };
}

installMatchMedia();
installDialog();
installMediaPlayback();

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
