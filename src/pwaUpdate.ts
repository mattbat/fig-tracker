export interface ApplyUpdateOptions {
  getRegistration?: () => Promise<ServiceWorkerRegistration | undefined>;
  container?: Pick<ServiceWorkerContainer, 'addEventListener' | 'removeEventListener'>;
  reload?: () => void;
  timeoutMs?: number;
}

export const UPDATE_TIMEOUT_MS = 3000;

/**
 * Switches to a downloaded service worker update and reloads (iPhone Home Screen safe).
 */
export async function applyUpdate({
  getRegistration = () => navigator.serviceWorker?.getRegistration() ?? Promise.resolve(undefined),
  container = navigator.serviceWorker,
  reload = () => window.location.reload(),
  timeoutMs = UPDATE_TIMEOUT_MS,
}: ApplyUpdateOptions = {}): Promise<void> {
  let waiting: ServiceWorker | null | undefined;
  try {
    waiting = (await getRegistration())?.waiting;
  } catch {
    waiting = null;
  }
  if (waiting && container) {
    const worker = waiting;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(finish, timeoutMs);
      function onState() {
        if (worker.state === 'activated') finish();
      }
      function finish() {
        clearTimeout(timer);
        container?.removeEventListener('controllerchange', finish);
        worker.removeEventListener('statechange', onState);
        resolve();
      }
      container.addEventListener('controllerchange', finish);
      worker.addEventListener('statechange', onState);
      worker.postMessage({ type: 'SKIP_WAITING' });
    });
  }
  reload();
}
