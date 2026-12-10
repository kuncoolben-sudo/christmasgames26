import { createFakeSocketFactory } from './fake-socket';

/**
 * Page-level tests replace `socket.io-client` with this factory, so the real pages and the real `RealtimeClient` run
 * against a socket the test controls:
 *
 *   vi.mock('socket.io-client', async () => ({ io: (await import('../../../test/socket-mock')).fakeIo }));
 */
export const fakeSockets = createFakeSocketFactory();
export const fakeIo = fakeSockets.factory;
