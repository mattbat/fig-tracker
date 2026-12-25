import { useEffect, useRef, useState, type ReactNode } from 'react';
import { figArtMeta, figArtUrl } from '../art/figs';
import { BETA } from '../beta';
import type { FigArtType, Placement } from '../engine/types';
import { containScroll, lockBodyScroll } from '../viewport';
import { TabIcon } from './TabIcons';

export type TabId = 'harvest' | 'orchard' | 'cuttings' | 'stats' | 'settings';

export function TopBar({
  title,
  subtitle,
  back,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: () => void;
  action?: ReactNode;
}) {
  const hasBoth = Boolean(back && action);
  return (
    <header className={hasBoth ? 'topbar topbar-has-both' : 'topbar'}>
      {back ? (
        <button type="button" className="icon-btn back-btn" aria-label="Back" onClick={back}>
          ‹ Back
        </button>
      ) : null}
      <div className="topbar-titles">
        <h1 className="topbar-title">
          {title}
          {BETA && <span className="beta-pill">Beta</span>}
        </h1>
        {subtitle && <p className="topbar-sub">{subtitle}</p>}
      </div>
      {action && <div className="topbar-action">{action}</div>}
    </header>
  );
}

const TABS: { id: TabId; label: string }[] = [
  { id: 'harvest', label: 'Harvest' },
  { id: 'orchard', label: 'Orchard' },
  { id: 'cuttings', label: 'Cuttings' },
  { id: 'stats', label: 'Stats' },
  { id: 'settings', label: 'Settings' },
];

export function TabBar({ active, onChange }: { active: TabId; onChange: (tab: TabId) => void }) {
  return (
    <nav className="tabbar" aria-label="Primary navigation">
      {TABS.map((t) => {
        const isActive = active === t.id;
        return (
          <button
            key={t.id}
            type="button"
            className={isActive ? 'tab-btn active' : 'tab-btn'}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChange(t.id)}
          >
            <span className="tab-icon" aria-hidden="true">
              <TabIcon id={t.id} active={isActive} />
            </span>
            <span className="tab-label">{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function FigPortrait({
  art,
  photoUrl,
  size = 56,
  alt = '',
  className = '',
}: {
  art: FigArtType;
  photoUrl?: string;
  size?: number;
  alt?: string;
  className?: string;
}) {
  const meta = figArtMeta(art);
  return (
    <span
      className={`fig-portrait ${className}`.trim()}
      style={{ width: size, height: size, borderColor: `${meta.accent}33` }}
    >
      <img src={photoUrl || figArtUrl(art)} alt={alt || `${meta.label} fig illustration`} loading="lazy" />
    </span>
  );
}

export function PlacementBadge({ placement }: { placement: Placement }) {
  return (
    <span className={`pill pill-${placement}`}>
      {placement === 'in-ground' ? 'In-Ground' : 'Container'}
    </span>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'seg-btn active' : 'seg-btn'}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Section({
  title,
  aside,
  stackedHead = false,
  children,
}: {
  title: string;
  aside?: ReactNode;
  stackedHead?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <div className={stackedHead ? 'section-head stacked' : 'section-head'}>
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <FigPortrait art="purple-bronze" size={96} />
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function Sheet({
  title,
  onClose,
  hideDone = false,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Hide the top-right Done button for forms that have explicit Save + Cancel buttons at the bottom. */
  hideDone?: boolean;
  children: ReactNode;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [viewportMetrics, setViewportMetrics] = useState<{ bottomInset: number; maxHeight: number | null }>({
    bottomInset: 0,
    maxHeight: null,
  });

  useEffect(() => {
    const unlock = lockBodyScroll();
    const uncontain = bodyRef.current ? containScroll(bodyRef.current) : undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    // Track iOS virtual keyboard via visualViewport so inputs/textareas stay visible above the keyboard
    const vv = window.visualViewport;
    const updateViewport = () => {
      if (!vv) return;
      const bottomInset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const maxHeight = bottomInset > 40 ? Math.max(220, Math.round(vv.height - 16)) : null;
      setViewportMetrics({ bottomInset, maxHeight });
    };
    if (vv) {
      updateViewport();
      vv.addEventListener('resize', updateViewport);
      vv.addEventListener('scroll', updateViewport);
    }

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !bodyRef.current?.contains(target)) return;
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      setTimeout(() => {
        if (typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }, 180);
    };
    document.addEventListener('focusin', onFocusIn);

    return () => {
      unlock();
      uncontain?.();
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocusIn);
      if (vv) {
        vv.removeEventListener('resize', updateViewport);
        vv.removeEventListener('scroll', updateViewport);
      }
    };
  }, [onClose]);

  return (
    <div
      className="sheet-backdrop"
      style={viewportMetrics.bottomInset > 0 ? { paddingBottom: viewportMetrics.bottomInset } : undefined}
      onClick={onClose}
      onTouchMove={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <div
        className="sheet"
        style={viewportMetrics.maxHeight ? { maxHeight: viewportMetrics.maxHeight } : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h2>{title}</h2>
          {!hideDone && (
            <button type="button" className="btn-ghost" onClick={onClose}>
              Done
            </button>
          )}
        </div>
        <div ref={bodyRef} className="sheet-body">
          {children}
        </div>
      </div>
    </div>
  );
}
