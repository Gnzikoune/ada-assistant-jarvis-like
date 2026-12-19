/**
 * Fond spatial holographique 2027 :
 * - nid d'abeilles hexagonal lumineux estompé vers les bords
 * - halos volumétriques subtils et mire optique concentrique
 * - axes géométriques ultra-fins et léger vignettage de profondeur
 */
export function HexBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden ada-hex-bg">
      {/* Halo atmosphérique central qui respire lentement */}
      <div
        className="ada-ambient-pulse absolute left-1/2 top-[49%] h-[min(92vw,960px)] w-[min(92vw,960px)] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(45, 212, 191, 0.22) 0%, rgba(14, 165, 233, 0.11) 28%, rgba(6, 78, 92, 0.06) 52%, rgba(3, 9, 14, 0) 74%)',
        }}
        aria-hidden="true"
      />

      {/* Second halo indigo subtil pour la profondeur latérale */}
      <div
        className="absolute -left-[8%] bottom-[4%] h-[42vw] w-[42vw] max-w-[620px] max-h-[620px] rounded-full opacity-70"
        style={{
          background:
            'radial-gradient(circle, rgba(99, 102, 241, 0.16) 0%, rgba(67, 56, 202, 0.05) 45%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Grille nid d'abeilles hexagonale SVG */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.46]"
        xmlns="http://www.w3.org/2000/svg"
        width="100%"
        height="100%"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id="ada-honeycomb"
            width="56"
            height="97"
            patternUnits="userSpaceOnUse"
            patternTransform="scale(0.88)"
          >
            <path
              d="M28 0 L56 16.17 L56 48.5 L28 64.67 L0 48.5 L0 16.17 Z M28 64.67 L28 97 M0 48.5 L0 80.83 L28 97 L56 80.83 L56 48.5"
              fill="none"
              stroke="rgba(45, 212, 191, 0.24)"
              strokeWidth="0.9"
            />
            <circle cx="28" cy="0" r="1" fill="rgba(94, 234, 212, 0.28)" />
            <circle cx="0" cy="48.5" r="0.9" fill="rgba(56, 189, 248, 0.2)" />
          </pattern>
          <radialGradient id="ada-hex-mask-grad" cx="50%" cy="49%" r="62%">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="44%" stopColor="white" stopOpacity="0.6" />
            <stop offset="80%" stopColor="white" stopOpacity="0.2" />
            <stop offset="100%" stopColor="white" stopOpacity="0.06" />
          </radialGradient>
          <mask id="ada-hex-mask">
            <rect width="100%" height="100%" fill="url(#ada-hex-mask-grad)" />
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="url(#ada-honeycomb)"
          mask="url(#ada-hex-mask)"
        />
      </svg>

      {/* Anneaux de mire spatiale & axes ultra-fins */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.34]"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <g fill="none" stroke="rgba(94, 234, 212, 0.24)">
          <circle cx="720" cy="442" r="320" strokeWidth="0.7" strokeDasharray="3 11" />
          <circle cx="720" cy="442" r="430" strokeWidth="0.55" opacity="0.55" />
          <circle cx="720" cy="442" r="560" strokeWidth="0.5" strokeDasharray="1 16" opacity="0.45" />
          <line x1="120" y1="442" x2="365" y2="442" strokeWidth="0.6" opacity="0.4" />
          <line x1="1075" y1="442" x2="1320" y2="442" strokeWidth="0.6" opacity="0.4" />
          <line x1="720" y1="115" x2="720" y2="175" strokeWidth="0.6" opacity="0.35" />
          <line x1="720" y1="710" x2="720" y2="775" strokeWidth="0.6" opacity="0.35" />
        </g>

        {/* Discrètes équerres optiques dans les 4 coins de la scène */}
        <g fill="none" stroke="rgba(94, 234, 212, 0.36)" strokeWidth="1.2">
          <path d="M 22 46 L 22 22 L 46 22" />
          <path d="M 1394 22 L 1418 22 L 1418 46" />
          <path d="M 22 854 L 22 878 L 46 878" />
          <path d="M 1394 878 L 1418 878 L 1418 854" />
        </g>
      </svg>

      {/* Texture scanline optique imperceptible */}
      <div className="ada-scanlines absolute inset-0 opacity-[0.16]" aria-hidden="true" />

      {/* Vignettage périphérique pour concentrer le regard sur le cœur */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 49%, transparent 38%, rgba(2, 6, 11, 0.55) 82%, rgba(1, 4, 8, 0.85) 100%)',
        }}
        aria-hidden="true"
      />
    </div>
  );
}
