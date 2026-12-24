import { useState } from 'react';
import { isStandalone } from '../viewport';

export function InstallHint() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem('fig-tracker.installHintDismissed') === '1';
    } catch {
      return false;
    }
  });
  if (dismissed || isStandalone()) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem('fig-tracker.installHintDismissed', '1');
    } catch {
      // ignore
    }
  };

  return (
    <aside className="callout" aria-label="Install Fig Tracker">
      <div className="row-between">
        <strong>Add Fig Tracker to your Home Screen</strong>
        <button type="button" className="btn-ghost" style={{ padding: '2px 6px', fontSize: '0.8rem' }} onClick={dismiss}>
          Got it
        </button>
      </div>
      <p style={{ margin: '4px 0 0' }}>
        In Safari, tap <b>Share</b> then <b>Add to Home Screen</b> so it opens full-screen and works offline in the garden.
      </p>
    </aside>
  );
}
