import { useEffect, type ReactNode } from 'react';
import { figArtMeta, figArtUrl } from '../art/figs';
import { BETA } from '../beta';
import type { FigArtType, Placement } from '../engine/types';

export type TabId = 'harvest' | 'orchard' | 'stats' | 'settings';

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
  return (
    <header className="topbar">
      <div className="topbar-left">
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
      </div>
      {action && <div className="topbar-action">{action}</div>}
    </header>
  );
}

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'harvest', label: 'Harvest', icon: '🧺' },
  { id: 'orchard', label: 'Orchard', icon: '🌿' },
  { id: 'stats', label: 'Stats', icon: '📊' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

export function TabBar({ active, onChange }: { active: TabId; onChange: (tab: TabId) => void }) {
  return (
    <nav className="tabbar" aria-label="Primary navigation">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          className={active === t.id ? 'tab-btn active' : 'tab-btn'}
          aria-current={active === t.id ? 'page' : undefined}
          onClick={() => onChange(t.id)}
        >
          <span className="tab-icon" aria-hidden="true">
            {t.icon}
          </span>
          <span className="tab-label">{t.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function FigPortrait({
  art,
  size = 56,
  alt = '',
  className = '',
}: {
  art: FigArtType;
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
      <img src={figArtUrl(art)} alt={alt || `${meta.label} fig illustration`} loading="lazy" />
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

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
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
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Done
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Toast({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>{message}</span>
      <div className="toast-actions">
        {actionLabel && onAction && (
          <button type="button" className="toast-btn" onClick={onAction}>
            {actionLabel}
          </button>
        )}
        <button type="button" className="toast-close" aria-label="Dismiss" onClick={onDismiss}>
          ×
        </button>
      </div>
    </div>
  );
}
