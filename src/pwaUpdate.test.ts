import { describe, expect, it, vi } from 'vitest';
import { applyUpdate, checkForUpdate } from './pwaUpdate';

describe('checkForUpdate', () => {
  it('handles offline and unsupported sessions cleanly', async () => {
    expect((await checkForUpdate({ isOnline: () => false })).status).toBe('offline');
    expect((await checkForUpdate({ isOnline: () => true, getRegistration: async () => undefined })).status).toBe(
      'unsupported',
    );
  });

  it('reports update-available when a waiting or newly installed worker exists, and up-to-date otherwise', async () => {
    const waiting = { state: 'installed' } as ServiceWorker;
    const ready = await checkForUpdate({
      isOnline: () => true,
      getRegistration: async () => ({ waiting, update: vi.fn() }) as unknown as ServiceWorkerRegistration,
    });
    expect(ready.status).toBe('update-available');

    const updateSpy = vi.fn().mockResolvedValue(undefined);
    const upToDate = await checkForUpdate({
      isOnline: () => true,
      getRegistration: async () =>
        ({ waiting: null, installing: null, update: updateSpy }) as unknown as ServiceWorkerRegistration,
    });
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(upToDate.status).toBe('up-to-date');

    // Simulates an installing worker transitioning to installed after reg.update()
    let onStateChange: (() => void) | undefined;
    const installingWorker = {
      state: 'installing',
      addEventListener: (_ev: string, fn: () => void) => {
        onStateChange = fn;
      },
      removeEventListener: vi.fn(),
    } as unknown as ServiceWorker;
    const regObj = {
      waiting: null as ServiceWorker | null,
      installing: null as ServiceWorker | null,
      update: vi.fn(async () => {
        regObj.installing = installingWorker;
        queueMicrotask(() => {
          (installingWorker as { state: string }).state = 'installed';
          onStateChange?.();
        });
      }),
    };
    const found = await checkForUpdate({
      isOnline: () => true,
      getRegistration: async () => regObj as unknown as ServiceWorkerRegistration,
      timeoutMs: 200,
    });
    expect(found.status).toBe('update-available');
  });

  it('returns error when reg.update throws', async () => {
    const res = await checkForUpdate({
      isOnline: () => true,
      getRegistration: async () =>
        ({
          waiting: null,
          update: vi.fn().mockRejectedValue(new Error('network')),
        }) as unknown as ServiceWorkerRegistration,
    });
    expect(res.status).toBe('error');
  });
});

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
