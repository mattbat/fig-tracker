import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { backedUpRecently, backUp, formatBackupDate, lastBackupAt } from '../data/backup';
import { db } from '../data/db';
import { applyUpdate } from '../pwaUpdate';
import { Sheet } from './ui';

export function UpdateBanner({ update = applyUpdate }: { update?: () => Promise<void> }) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });

  const [asking, setAsking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!needRefresh) return null;

  const startUpdate = async () => {
    setUpdating(true);
    await update();
  };

  const onUpdate = async () => {
    const hasData = (await db.trees.count()) > 0;
    if (!hasData || backedUpRecently()) return startUpdate();
    setMessage(null);
    setAsking(true);
  };

  const backUpThenUpdate = async () => {
    const before = lastBackupAt();
    const result = await backUp();
    if (lastBackupAt() === before) {
      setMessage(`${result} Nothing was updated.`);
      return;
    }
    await startUpdate();
  };

  if (asking) {
    return (
      <Sheet title="Update Fig Tracker" onClose={() => setAsking(false)}>
        <p style={{ margin: 0 }}>
          Updating keeps all of your trees and harvest logs on this device. Want a backup first, just in case?
        </p>
        <p className="muted" style={{ margin: 0 }}>
          Last backup: {formatBackupDate(lastBackupAt())}
        </p>
        {message && (
          <p className="callout" role="status" style={{ margin: 0 }}>
            {message}
          </p>
        )}
        <div className="stack">
          <button type="button" className="btn btn-wide" disabled={updating} onClick={() => void backUpThenUpdate()}>
            {updating ? 'Updating…' : 'Back up, then update'}
          </button>
          <button type="button" className="btn btn-secondary btn-wide" disabled={updating} onClick={() => void startUpdate()}>
            Update without a backup
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <div className="update-banner" role="status">
      <div className="update-banner-lead">
        <span className="update-banner-dot" aria-hidden="true" />
        <span className="update-banner-text">Update available</span>
      </div>
      <div className="update-banner-actions">
        <button type="button" className="update-banner-dismiss" onClick={() => setNeedRefresh(false)}>
          Later
        </button>
        <button type="button" className="update-banner-cta" disabled={updating} onClick={() => void onUpdate()}>
          {updating ? 'Updating…' : 'Update'}
        </button>
      </div>
    </div>
  );
}
