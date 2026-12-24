export interface CheckForUpdateOptions {
  getRegistration?: () => Promise<ServiceWorkerRegistration | undefined>;
  isOnline?: () => boolean;
  timeoutMs?: number;
}

export type UpdateCheckResult =
  | { status: 'update-available'; message: string }
  | { status: 'up-to-date'; message: string }
  | { status: 'offline'; message: string }
  | { status: 'unsupported'; message: string }
  | { status: 'error'; message: string };

/**
 * Checks the active service worker registration for a newer app build.
 */
export async function checkForUpdate({
  getRegistration = () => navigator.serviceWorker?.getRegistration() ?? Promise.resolve(undefined),
  isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false,
  timeoutMs = 5000,
}: CheckForUpdateOptions = {}): Promise<UpdateCheckResult> {
  if (!isOnline()) {
    return { status: 'offline', message: 'Connect to the internet to check for updates.' };
  }

  let reg: ServiceWorkerRegistration | undefined;
  try {
    reg = await getRegistration();
  } catch {
    return { status: 'error', message: 'Could not check for updates right now.' };
  }

  if (!reg) {
    return { status: 'unsupported', message: 'Automatic updates aren’t active in this session.' };
  }

  if (reg.waiting) {
    return { status: 'update-available', message: 'An update is ready to install.' };
  }

  try {
    await reg.update();
  } catch {
    return { status: 'error', message: 'Could not reach the update server. Try again later.' };
  }

  if (reg.waiting) {
    return { status: 'update-available', message: 'An update is ready to install.' };
  }

  const installing = reg.installing;
  if (installing) {
    const installed = await new Promise<boolean>((resolve) => {
      if (installing.state === 'installed') {
        resolve(true);
        return;
      }
      const timer = setTimeout(() => {
        installing.removeEventListener('statechange', onState);
        resolve(Boolean(reg?.waiting));
      }, timeoutMs);
      function onState() {
        if (installing!.state === 'installed') {
          clearTimeout(timer);
          installing!.removeEventListener('statechange', onState);
          resolve(true);
        } else if (installing!.state === 'redundant') {
          clearTimeout(timer);
          installing!.removeEventListener('statechange', onState);
          resolve(false);
        }
      }
      installing.addEventListener('statechange', onState);
    });
    if (installed) {
      return { status: 'update-available', message: 'An update is ready to install.' };
    }
  }

  return { status: 'up-to-date', message: 'You’re on the latest version.' };
}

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
