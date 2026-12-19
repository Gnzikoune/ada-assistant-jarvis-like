export type AdaCoreState = 'idle' | 'listening' | 'thinking' | 'ready' | 'error';

interface AdaCoreProps {
  state: AdaCoreState;
  size?: 'lg' | 'md';
}

const STATE_PALETTE: Record<
  AdaCoreState,
  { stroke: string; accent: string; glow: string; label: string }
> = {
  idle: {
    stroke: '#38BDF8',
    accent: '#0EA5E9',
    glow: 'rgba(14, 165, 233, 0.24)',
    label: 'Ada en veille',
  },
  listening: {
    stroke: '#7DD3FC',
    accent: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.42)',
    label: 'Écoute en cours…',
  },
  thinking: {
    stroke: '#38BDF8',
    accent: '#E0F2FE',
    glow: 'rgba(56, 189, 248, 0.48)',
    label: 'Analyse en cours…',
  },
  ready: {
    stroke: '#34D399',
    accent: '#6EE7B7',
    glow: 'rgba(52, 211, 153, 0.32)',
    label: 'Prêt',
  },
  error: {
    stroke: '#F87171',
    accent: '#FCA5A5',
    glow: 'rgba(248, 113, 113, 0.28)',
    label: 'Action requise',
  },
};

export function AdaCore({ state, size = 'lg' }: AdaCoreProps) {
  const palette = STATE_PALETTE[state];
  const dimensionClass = size === 'lg' ? 'h-48 w-48 sm:h-56 sm:w-56' : 'h-24 w-24';

  const outerRingClass =
    state === 'thinking' ? 'ada-ring-fast' : 'ada-ring-cw';
  const innerRingClass =
    state === 'thinking' ? 'ada-ring-ccw' : 'ada-ring-ccw';

  return (
    <div
      className="relative flex items-center justify-center select-none"
      role="img"
      aria-label={palette.label}
    >
      {/* Halo ambiant discret */}
      <div
        className={`pointer-events-none absolute rounded-full blur-2xl transition-colors duration-300 ${
          size === 'lg' ? 'h-44 w-44 sm:h-52 sm:w-52' : 'h-20 w-20'
        }`}
        style={{ backgroundColor: palette.glow }}
      />

      <svg
        viewBox="0 0 240 240"
        className={`relative z-10 ${dimensionClass}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Anneau fixe externe fin */}
        <circle
          cx="120"
          cy="120"
          r="108"
          stroke={palette.stroke}
          strokeOpacity="0.16"
          strokeWidth="1"
        />

        {/* Couronne graduée rotative lente */}
        <g className={outerRingClass}>
          <circle
            cx="120"
            cy="120"
            r="96"
            stroke={palette.stroke}
            strokeOpacity="0.42"
            strokeWidth="1.5"
            strokeDasharray="10 14 2 10 26 12"
            strokeLinecap="round"
          />
          <circle
            cx="120"
            cy="120"
            r="84"
            stroke={palette.stroke}
            strokeOpacity="0.22"
            strokeWidth="1"
            strokeDasharray="48 22"
          />
        </g>

        {/* Anneau intermédiaire à arcs optiques contre-rotatif */}
        <g className={innerRingClass}>
          <path
            d="M 120 48 A 72 72 0 0 1 186 92"
            stroke={palette.accent}
            strokeOpacity="0.85"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M 120 192 A 72 72 0 0 1 54 148"
            stroke={palette.stroke}
            strokeOpacity="0.7"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M 64 76 A 72 72 0 0 1 104 50"
            stroke={palette.stroke}
            strokeOpacity="0.4"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle
            cx="120"
            cy="120"
            r="60"
            stroke={palette.stroke}
            strokeOpacity="0.3"
            strokeWidth="1"
            strokeDasharray="3 8"
          />
        </g>

        {/* Réticule central discret */}
        <line x1="120" y1="74" x2="120" y2="86" stroke={palette.accent} strokeOpacity="0.45" strokeWidth="1" />
        <line x1="120" y1="154" x2="120" y2="166" stroke={palette.accent} strokeOpacity="0.45" strokeWidth="1" />
        <line x1="74" y1="120" x2="86" y2="120" stroke={palette.accent} strokeOpacity="0.45" strokeWidth="1" />
        <line x1="154" y1="120" x2="166" y2="120" stroke={palette.accent} strokeOpacity="0.45" strokeWidth="1" />

        {/* Cœur lumineux central */}
        <g className="ada-core-breathe">
          <circle
            cx="120"
            cy="120"
            r="38"
            fill={palette.glow}
          />
          <circle
            cx="120"
            cy="120"
            r="30"
            stroke={palette.accent}
            strokeOpacity="0.88"
            strokeWidth="1.75"
          />
          <circle
            cx="120"
            cy="120"
            r="16"
            fill={palette.accent}
            fillOpacity="0.2"
            stroke={palette.accent}
            strokeOpacity="0.95"
            strokeWidth="1.5"
          />
          <circle cx="120" cy="120" r="6" fill={palette.accent} />
        </g>
      </svg>
    </div>
  );
}
