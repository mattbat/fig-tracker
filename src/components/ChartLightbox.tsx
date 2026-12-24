import { useEffect, useRef, type ReactNode } from 'react';
import { containScroll, lockBodyScroll } from '../viewport';
import { Segmented } from './ui';

export type ChartFitMode = 'fit' | 'wide';

export function ChartLightbox({
  title,
  subtitle,
  fitMode,
  onFitModeChange,
  showFitToggle = true,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  fitMode: ChartFitMode;
  onFitModeChange: (mode: ChartFitMode) => void;
  showFitToggle?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unlock = lockBodyScroll();
    const uncontain = bodyRef.current ? containScroll(bodyRef.current) : undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unlock();
      uncontain?.();
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div className="fullscreen-modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fullscreen-head">
        <div>
          <h2>{title}</h2>
          {subtitle && (
            <div className="muted" style={{ fontSize: '0.76rem' }}>
              {subtitle}
            </div>
          )}
        </div>
        <div className="row-wrap">
          {showFitToggle && (
            <Segmented
              label="Chart width mode"
              value={fitMode}
              onChange={onFitModeChange}
              options={[
                { value: 'fit', label: 'Fit' },
                { value: 'wide', label: 'Wide' },
              ]}
            />
          )}
          <button type="button" className="btn btn-sm btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <div ref={bodyRef} className="fullscreen-body">
        {children}
      </div>
    </div>
  );
}
