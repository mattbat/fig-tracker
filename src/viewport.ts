export function isStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

export function appHeight(): number {
  const inner = window.innerHeight;
  const portrait = window.innerWidth < inner;
  if (isStandalone() && portrait && window.screen.height > inner) return window.screen.height;
  return inner;
}

export function trackAppHeight(): () => void {
  const update = () => document.documentElement.style.setProperty('--app-height', `${appHeight()}px`);
  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  return () => {
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
  };
}

/**
 * Stops pinch-to-zoom on iOS Safari (which ignores user-scalable=no in the
 * viewport meta tag). One-finger scrolling stays untouched.
 */
export function blockZoom(): () => void {
  const cancel = (e: Event) => e.preventDefault();
  const cancelMultiTouch = (e: TouchEvent) => {
    if (e.touches.length > 1) e.preventDefault();
  };
  const gestures = ['gesturestart', 'gesturechange', 'gestureend'];
  gestures.forEach((g) => document.addEventListener(g, cancel, { passive: false }));
  document.addEventListener('touchmove', cancelMultiTouch, { passive: false });
  return () => {
    gestures.forEach((g) => document.removeEventListener(g, cancel));
    document.removeEventListener('touchmove', cancelMultiTouch);
  };
}

/**
 * Prevents vertical touch swipes on a modal sheet from scroll-chaining into
 * the page behind it on iOS Safari.
 */
export function containScroll(el: HTMLElement): () => void {
  let lastX = 0;
  let lastY = 0;
  const start = (e: TouchEvent) => {
    lastX = e.touches[0]?.clientX ?? 0;
    lastY = e.touches[0]?.clientY ?? 0;
  };
  const move = (e: TouchEvent) => {
    const touch = e.touches[0];
    if (!touch || e.touches.length > 1) return;
    const dx = touch.clientX - lastX;
    const dy = touch.clientY - lastY;
    lastX = touch.clientX;
    lastY = touch.clientY;
    if (Math.abs(dx) > Math.abs(dy)) return;
    const canScroll = el.scrollHeight > el.clientHeight + 1;
    if (!canScroll) {
      e.preventDefault();
      return;
    }
    const atTop = el.scrollTop <= 0;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    if ((dy > 0 && atTop) || (dy < 0 && atBottom)) e.preventDefault();
  };
  el.addEventListener('touchstart', start, { passive: true });
  el.addEventListener('touchmove', move, { passive: false });
  return () => {
    el.removeEventListener('touchstart', start);
    el.removeEventListener('touchmove', move);
  };
}

let bodyLockDepth = 0;
let savedScrollY = 0;

/** Locks background document scrolling while a modal or sheet is open. */
export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  bodyLockDepth += 1;
  if (bodyLockDepth === 1) {
    savedScrollY = window.scrollY;
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${savedScrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    bodyLockDepth = Math.max(0, bodyLockDepth - 1);
    if (bodyLockDepth === 0) {
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.width = '';
      if (typeof window.scrollTo === 'function') {
        try {
          window.scrollTo(0, savedScrollY);
        } catch {
          // jsdom does not implement scrollTo
        }
      }
    }
  };
}
