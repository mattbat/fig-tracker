import { describe, expect, it, vi } from 'vitest';
import { applyUpdate } from './pwaUpdate';

describe('applyUpdate', () => {
  it('reloads immediately when no waiting worker exists', async () => {
    const reload = vi.fn();
    await applyUpdate({
      getRegistration: async () => undefined,
      container: undefined,
      reload,
    });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('posts SKIP_WAITING and reloads once controllerchange fires', async () => {
    const listeners = new Map<string, () => void>();
    const postMessage = vi.fn(() => {
      listeners.get('controllerchange')?.();
    });
    const reload = vi.fn();
    const fakeWorker = {
      state: 'installed',
      postMessage,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as ServiceWorker;

    await applyUpdate({
      getRegistration: async () => ({ waiting: fakeWorker }) as unknown as ServiceWorkerRegistration,
      container: {
        addEventListener: (ev: string, fn: EventListenerOrEventListenerObject) => {
          listeners.set(ev, fn as () => void);
        },
        removeEventListener: vi.fn(),
      },
      reload,
      timeoutMs: 100,
    });

    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
