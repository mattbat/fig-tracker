import { markVersionSeen, type Release } from '../data/whatsNew';
import { Sheet } from './ui';

export function WhatsNew({ release, onClose }: { release: Release; onClose: () => void }) {
  const close = () => {
    markVersionSeen(release.version);
    onClose();
  };

  return (
    <Sheet title={`What’s new in ${release.version}`} onClose={close}>
      <p className="muted" style={{ margin: 0 }}>
        Released {release.date}
      </p>
      {release.new && release.new.length > 0 && (
        <div>
          <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--serif)', color: 'var(--plum)' }}>New</h3>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {release.new.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {release.improved && release.improved.length > 0 && (
        <div>
          <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--serif)', color: 'var(--plum)' }}>Improved</h3>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {release.improved.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {release.fixed && release.fixed.length > 0 && (
        <div>
          <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--serif)', color: 'var(--plum)' }}>Fixed</h3>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {release.fixed.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="btn btn-wide" onClick={close}>
        Sounds Good
      </button>
    </Sheet>
  );
}
