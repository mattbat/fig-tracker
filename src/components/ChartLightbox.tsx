import { useEffect, useRef, useState, type ReactNode } from 'react';
import { containScroll, lockBodyScroll } from '../viewport';
import { Segmented } from './ui';

export type ChartFitMode = 'fit' | 'wide';

export function ChartLightbox({
  title,
  subtitle,
  fitMode,
  onFitModeChange,
  showFitToggle = true,
  onShare,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  fitMode: ChartFitMode;
  onFitModeChange: (mode: ChartFitMode) => void;
  showFitToggle?: boolean;
  onShare?: (container: HTMLElement | null) => Promise<string | void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState('');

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

  const handleShare = async () => {
    if (!onShare || sharing) return;
    setSharing(true);
    setShareNote('');
    try {
      const msg = await onShare(bodyRef.current);
      if (msg) setShareNote(msg);
    } catch (e) {
      setShareNote(e instanceof Error ? e.message : 'Could not export chart.');
    } finally {
      setSharing(false);
    }
  };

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
          {onShare && (
            <button type="button" className="btn btn-sm btn-olive" disabled={sharing} onClick={() => void handleShare()}>
              {sharing ? 'Exporting…' : 'Share'}
            </button>
          )}
          <button type="button" className="btn btn-sm btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <div ref={bodyRef} className="fullscreen-body">
        {shareNote && (
          <p className="callout" role="status" style={{ margin: 0 }}>
            {shareNote}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
