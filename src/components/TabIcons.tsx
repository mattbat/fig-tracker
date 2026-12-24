import type { TabId } from './ui';

/**
 * Custom flat botanical SVG navigation icons designed specifically for Fig Tracker's
 * Rustic Gouache aesthetic (plum, olive, crimson, terracotta, walnut).
 */
export function TabIcon({ id, active }: { id: TabId; active: boolean }) {
  const stroke = active ? '#3F1F3A' : '#6C5B4F';
  const fillSoft = active ? 'rgba(63, 31, 58, 0.14)' : 'none';

  if (id === 'harvest') {
    // Pair of stylized figs (whole fig + halved fig with crimson heart)
    return (
      <svg className="tab-svg" viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
        {/* Stem */}
        <path d="M9.5 4.2c.2-1 .8-1.6 1.5-1.9" stroke={active ? '#5D703E' : stroke} strokeWidth="1.7" strokeLinecap="round" />
        {/* Back whole fig */}
        <path
          d="M9.5 4.5c.3 2.1-2.5 3.6-3.7 6.2-1.1 2.4-.2 5.9 2.6 7.3 1.4.7 3.1.7 4.4 0 2.5-1.3 3.4-4.7 2.4-7.2-1.1-2.6-3.7-4.1-3.5-6.3-.7-.1-1.5-.1-2.2 0Z"
          fill={active ? '#4A2543' : 'none'}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        {/* Foreground halved fig */}
        <path
          d="M15.8 9.2c.2 1.4 2.1 2.5 2.7 4.4.6 2-.3 4.8-2.7 5.7-2.4.9-4.9-.8-5.1-3.4-.2-2.2 1.6-3.6 2.9-5.1.6-.7 1.3-1.4 2.2-1.6Z"
          fill={active ? '#F8F1E3' : '#FDF9F0'}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        {/* Crimson berry center */}
        <path
          d="M15.4 11.9c.7.9 1.6 1.8 1.7 3.1.1 1.4-.9 2.6-2.2 2.7-1.3.1-2.3-.9-2.2-2.2.1-1.4 1.3-2.4 2.7-3.6Z"
          fill={active ? '#B5443C' : 'rgba(108, 91, 79, 0.25)'}
        />
      </svg>
    );
  }

  if (id === 'orchard') {
    // Stylized fig tree with organic canopy and trunk
    return (
      <svg className="tab-svg" viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
        {/* Lush canopy */}
        <path
          d="M12 3.2c-2.2 0-3.9 1.4-4.3 3.3-2 .3-3.5 1.9-3.5 3.9 0 2.2 1.8 4 4.1 4h7.4c2.3 0 4.1-1.8 4.1-4 0-2-1.5-3.6-3.5-3.9C15.9 4.6 14.2 3.2 12 3.2Z"
          fill={active ? '#5D703E' : fillSoft}
          stroke={active ? '#3D4D24' : stroke}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        {/* Subtle hanging figs in canopy when active */}
        {active && (
          <>
            <circle cx="9.2" cy="10.2" r="1.15" fill="#3F1F3A" />
            <circle cx="14.9" cy="9.4" r="1.15" fill="#3F1F3A" />
          </>
        )}
        {/* Trunk & branches */}
        <path
          d="M12 12.2V20.5M12 15.2l-2.4-1.7M12 14.4l2.3-1.6M8.6 20.5h6.8"
          stroke={active ? '#5B3E2B' : stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (id === 'cuttings') {
    // Stylized woody fig tree cutting stick with angled pruning cut, leaf-scar nodes, and sprouting leaf
    return (
      <svg className="tab-svg" viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
        {/* Sprouting tender fig leaf from upper node */}
        <path
          d="M13.6 10.6c1.5-3 4.8-3.4 6-1.8.6 1.6-1.5 3.7-5.4 3.2Z"
          fill={active ? '#5D703E' : fillSoft}
          stroke={active ? '#3D4D24' : stroke}
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        {/* Woody fig cutting stick with 45-degree top pruning cut */}
        <path
          d="M5.4 18.8 13.4 5.2l3.4 1.9-8 13.5Z"
          fill={active ? '#C9884B' : 'none'}
          stroke={stroke}
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
        {/* Pale pith highlight on top angled cut when active */}
        {active && <path d="M13.9 6.1 16.2 7.4" stroke="#F8F1E3" strokeWidth="1.3" strokeLinecap="round" />}
        {/* Characteristic fig node / leaf-scar rings along the stick */}
        <path
          d="M10.7 10.1 13.7 11.8M8.1 14.5 11.1 16.2"
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* Dormant bud at lower node */}
        <circle cx="8" cy="13.7" r="1.15" fill={active ? '#5D703E' : stroke} />
      </svg>
    );
  }

  if (id === 'stats') {
    // Stylized orchard harvest bar chart with rising botanical trend curve
    return (
      <svg className="tab-svg" viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
        <rect
          x="3.6"
          y="13.5"
          width="3.8"
          height="6.7"
          rx="1.2"
          fill={active ? '#C9884B' : 'none'}
          stroke={stroke}
          strokeWidth="1.65"
        />
        <rect
          x="10.1"
          y="9.8"
          width="3.8"
          height="10.4"
          rx="1.2"
          fill={active ? '#5D703E' : 'none'}
          stroke={stroke}
          strokeWidth="1.65"
        />
        <rect
          x="16.6"
          y="6.2"
          width="3.8"
          height="14"
          rx="1.2"
          fill={active ? '#3F1F3A' : 'none'}
          stroke={stroke}
          strokeWidth="1.65"
        />
        {/* Gentle growth arc */}
        <path
          d="M4.5 9.8C8.2 8.7 11.4 6.6 15.6 3.8"
          stroke={active ? '#B5443C' : stroke}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="15.8" cy="3.8" r="1.2" fill={active ? '#B5443C' : stroke} />
      </svg>
    );
  }

  // Settings: clean flat minimalist precision sliders / botanical dial
  return (
    <svg className="tab-svg" viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
      <path
        d="M4 7h4.5M14.5 7H20M4 12h9.5M18.5 12H20M4 17h2.5M11.5 17H20"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle
        cx="11.5"
        cy="7"
        r="2.4"
        fill={active ? '#C9884B' : '#FDF9F0'}
        stroke={stroke}
        strokeWidth="1.75"
      />
      <circle
        cx="16"
        cy="12"
        r="2.4"
        fill={active ? '#5D703E' : '#FDF9F0'}
        stroke={stroke}
        strokeWidth="1.75"
      />
      <circle
        cx="9"
        cy="17"
        r="2.4"
        fill={active ? '#3F1F3A' : '#FDF9F0'}
        stroke={stroke}
        strokeWidth="1.75"
      />
    </svg>
  );
}
