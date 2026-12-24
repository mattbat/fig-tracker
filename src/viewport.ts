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
