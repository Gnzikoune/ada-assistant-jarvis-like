/**
 * Fond spatial afrofuturiste high-tech :
 * - motifs géométriques sacrés (chevrons Ndébélé, losanges Kente, rythmes Bogolan)
 *   gravés façon circuits imprimés en or royal, bronze et sarcelle vibranium
 * - astrolabe solaire concentrique à double rotation lente autour de la sphère
 * - rubans architecturaux latéraux discrets pour grands écrans et TV
 * - vignettage profond préservant la lisibilité parfaite du HUD
 */
function KentePillar({ side }: { side: 'left' | 'right' }) {
  const patternId = `ada-kente-band-${side}`;
  const fadeId = `ada-pillar-fade-${side}`;
  const maskId = `ada-pillar-mask-${side}`;
  const positionClass = side === 'left' ? 'left-0' : 'right-0';

  return (
    <svg
      className={`absolute inset-y-0 ${positionClass} hidden h-full w-8 opacity-55 lg:block xl:w-10`}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <pattern id={patternId} width="28" height="56" patternUnits="userSpaceOnUse">
          <path
            d="M2 0 L14 14 L26 0 M2 28 L14 14 L26 28 M2 28 L14 42 L26 28 M2 56 L14 42 L26 56"
            fill="none"
            stroke="rgba(234, 179, 80, 0.28)"
            strokeWidth="1"
          />
          <line x1="14" y1="0" x2="14" y2="56" stroke="rgba(45, 212, 191, 0.22)" strokeWidth="0.6" />
          <polygon points="14,10 18,14 14,18 10,14" fill="rgba(245, 190, 90, 0.22)" />
          <polygon points="14,38 18,42 14,46 10,42" fill="rgba(45, 212, 191, 0.2)" />
        </pattern>
        <linearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="white" stopOpacity="0" />
          <stop offset="20%" stopColor="white" stopOpacity="0.7" />
          <stop offset="50%" stopColor="white" stopOpacity="1" />
          <stop offset="80%" stopColor="white" stopOpacity="0.7" />
          <stop offset="100%" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id={maskId}>
          <rect width="100%" height="100%" fill={`url(#${fadeId})`} />
        </mask>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} mask={`url(#${maskId})`} />
    </svg>
  );
}

export function HexBackground() {
  // 24 rayons géométriques réguliers pour l'astrolabe sacré central
  const radialTicks = Array.from({ length: 24 }, (_, i) => i * 15);
  // 12 pointes triangulaires cardinales/intermédiaires
  const solarTeeth = Array.from({ length: 12 }, (_, i) => i * 30);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden ada-hex-bg">
      {/* Halo atmosphérique central : fixe sur mobile, pulsation douce sur desktop/TV */}
      <div
        className="absolute left-1/2 top-[49%] h-[min(94vw,980px)] w-[min(94vw,980px)] -translate-x-1/2 -translate-y-1/2 rounded-full lg:ada-ambient-pulse"
        style={{
          background:
            'radial-gradient(circle, rgba(45, 212, 191, 0.2) 0%, rgba(234, 179, 80, 0.1) 28%, rgba(14, 116, 144, 0.08) 52%, rgba(3, 7, 11, 0) 74%)',
        }}
        aria-hidden="true"
      />

      {/* Lueur chaude bronze / ocre en bas à gauche pour la profondeur royale (desktop/TV) */}
      <div
        className="absolute -left-[10%] bottom-[2%] hidden h-[46vw] w-[46vw] max-w-[680px] max-h-[680px] rounded-full opacity-75 sm:block"
        style={{
          background:
            'radial-gradient(circle, rgba(217, 119, 6, 0.16) 0%, rgba(180, 83, 9, 0.06) 44%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Lueur émeraude / or subtile en haut à droite (desktop/TV) */}
      <div
        className="absolute -right-[8%] -top-[6%] hidden h-[42vw] w-[42vw] max-w-[620px] max-h-[620px] rounded-full opacity-65 sm:block"
        style={{
          background:
            'radial-gradient(circle, rgba(234, 179, 8, 0.12) 0%, rgba(13, 148, 136, 0.08) 42%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Trame géométrique afrofuturiste : losanges Kente, chevrons Ndébélé & micro-circuits */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.68]"
        xmlns="http://www.w3.org/2000/svg"
        width="100%"
        height="100%"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id="ada-afro-circuit"
            width="96"
            height="96"
            patternUnits="userSpaceOnUse"
            patternTransform="scale(0.95)"
          >
            {/* Grand losange extérieur sarcelle */}
            <path
              d="M48 4 L92 48 L48 92 L4 48 Z"
              fill="none"
              stroke="rgba(45, 212, 191, 0.19)"
              strokeWidth="0.9"
            />
            {/* Losange imbriqué or royal */}
            <path
              d="M48 16 L80 48 L48 80 L16 48 Z"
              fill="none"
              stroke="rgba(234, 179, 80, 0.21)"
              strokeWidth="0.8"
            />
            {/* Chevrons Ndébélé aux 4 faces cardinales */}
            <path
              d="M36 0 L48 12 L60 0 M36 96 L48 84 L60 96 M0 36 L12 48 L0 60 M96 36 L84 48 L96 60"
              fill="none"
              stroke="rgba(217, 155, 58, 0.26)"
              strokeWidth="0.95"
            />
            {/* Croix géométrique centrale style Kente / Bogolan */}
            <path
              d="M48 28 L68 48 L48 68 L28 48 Z"
              fill="rgba(234, 179, 80, 0.035)"
              stroke="rgba(45, 212, 191, 0.16)"
              strokeWidth="0.7"
            />
            <path
              d="M48 38 L58 48 L48 58 L38 48 Z"
              fill="none"
              stroke="rgba(245, 190, 90, 0.3)"
              strokeWidth="0.8"
            />
            {/* Traces de circuit fin reliant les motifs */}
            <path
              d="M0 48 H16 M80 48 H96 M48 0 V16 M48 80 V96"
              fill="none"
              stroke="rgba(94, 234, 212, 0.18)"
              strokeWidth="0.65"
            />
            {/* Nœuds lumineux (or & cyan) */}
            <circle cx="48" cy="48" r="1.7" fill="rgba(245, 190, 90, 0.42)" />
            <circle cx="48" cy="4" r="1" fill="rgba(94, 234, 212, 0.35)" />
            <circle cx="92" cy="48" r="1" fill="rgba(94, 234, 212, 0.35)" />
            <circle cx="0" cy="0" r="1.1" fill="rgba(234, 179, 80, 0.3)" />
            <circle cx="48" cy="16" r="0.9" fill="rgba(245, 190, 90, 0.36)" />
            <circle cx="16" cy="48" r="0.9" fill="rgba(245, 190, 90, 0.36)" />
          </pattern>

          <radialGradient id="ada-afro-mask-grad" cx="50%" cy="49%" r="64%">
            <stop offset="0%" stopColor="white" stopOpacity="0.95" />
            <stop offset="40%" stopColor="white" stopOpacity="0.62" />
            <stop offset="76%" stopColor="white" stopOpacity="0.26" />
            <stop offset="100%" stopColor="white" stopOpacity="0.08" />
          </radialGradient>
          <mask id="ada-afro-mask">
            <rect width="100%" height="100%" fill="url(#ada-afro-mask-grad)" />
          </mask>
        </defs>

        <rect
          width="100%"
          height="100%"
          fill="url(#ada-afro-circuit)"
          mask="url(#ada-afro-mask)"
        />
      </svg>

      {/* Piliers latéraux géométriques style Kente (visibles sur moniteurs & TV) */}
      <KentePillar side="left" />
      <KentePillar side="right" />

      {/* Astrolabe solaire sacré concentrique : fixe sur mobile, double rotation lente sur desktop/TV */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.38] lg:opacity-[0.44]"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {/* Anneau extérieur gravé */}
        <g
          className="lg:ada-spin-afro-cw"
          style={{ transformBox: 'view-box', transformOrigin: '720px 442px' }}
          fill="none"
        >
          <circle
            cx="720"
            cy="442"
            r="395"
            stroke="rgba(234, 179, 80, 0.28)"
            strokeWidth="0.9"
            strokeDasharray="10 8 2 8"
          />
          <circle
            cx="720"
            cy="442"
            r="412"
            stroke="rgba(45, 212, 191, 0.2)"
            strokeWidth="0.7"
          />
          {radialTicks.map((deg) => (
            <line
              key={deg}
              x1="720"
              y1="30"
              x2="720"
              y2={deg % 45 === 0 ? '52' : '42'}
              stroke={deg % 45 === 0 ? 'rgba(245, 190, 90, 0.55)' : 'rgba(94, 234, 212, 0.3)'}
              strokeWidth={deg % 45 === 0 ? '1.4' : '0.8'}
              transform={`rotate(${deg} 720 442)`}
            />
          ))}
        </g>

        {/* Couronne intérieure à chevrons solaires */}
        <g
          className="lg:ada-spin-afro-ccw"
          style={{ transformBox: 'view-box', transformOrigin: '720px 442px' }}
          fill="none"
        >
          <circle
            cx="720"
            cy="442"
            r="318"
            stroke="rgba(245, 190, 90, 0.32)"
            strokeWidth="0.85"
            strokeDasharray="4 10"
          />
          <circle
            cx="720"
            cy="442"
            r="338"
            stroke="rgba(45, 212, 191, 0.24)"
            strokeWidth="0.65"
          />
          {solarTeeth.map((deg) => (
            <path
              key={deg}
              d="M713 106 L720 94 L727 106"
              stroke="rgba(245, 190, 90, 0.48)"
              strokeWidth="1.15"
              transform={`rotate(${deg} 720 442)`}
            />
          ))}
        </g>

        {/* Axes horizon / zénith gravés façon circuit royal */}
        <g fill="none">
          <path
            d="M 90 442 H 265 L 285 426 H 335"
            stroke="rgba(234, 179, 80, 0.32)"
            strokeWidth="0.8"
          />
          <path
            d="M 1350 442 H 1175 L 1155 426 H 1105"
            stroke="rgba(234, 179, 80, 0.32)"
            strokeWidth="0.8"
          />
          <path
            d="M 120 456 H 255"
            stroke="rgba(45, 212, 191, 0.22)"
            strokeWidth="0.65"
          />
          <path
            d="M 1320 456 H 1185"
            stroke="rgba(45, 212, 191, 0.22)"
            strokeWidth="0.65"
          />
          <line x1="720" y1="90" x2="720" y2="152" stroke="rgba(234, 179, 80, 0.28)" strokeWidth="0.7" />
          <line x1="720" y1="732" x2="720" y2="800" stroke="rgba(234, 179, 80, 0.28)" strokeWidth="0.7" />
          <circle cx="285" cy="426" r="2.2" fill="rgba(245, 190, 90, 0.48)" />
          <circle cx="1155" cy="426" r="2.2" fill="rgba(245, 190, 90, 0.48)" />
        </g>

        {/* Équerres royales bicolores (or + cyan) dans les 4 coins */}
        <g fill="none" strokeWidth="1.35">
          <path d="M 22 52 L 22 22 L 52 22" stroke="rgba(245, 190, 90, 0.48)" />
          <path d="M 30 44 L 30 30 L 44 30" stroke="rgba(94, 234, 212, 0.34)" />

          <path d="M 1388 22 L 1418 22 L 1418 52" stroke="rgba(245, 190, 90, 0.48)" />
          <path d="M 1396 30 L 1410 30 L 1410 44" stroke="rgba(94, 234, 212, 0.34)" />

          <path d="M 22 848 L 22 878 L 52 878" stroke="rgba(245, 190, 90, 0.48)" />
          <path d="M 30 856 L 30 870 L 44 870" stroke="rgba(94, 234, 212, 0.34)" />

          <path d="M 1388 878 L 1418 878 L 1418 848" stroke="rgba(245, 190, 90, 0.48)" />
          <path d="M 1396 870 L 1410 870 L 1410 856" stroke="rgba(94, 234, 212, 0.34)" />
        </g>
      </svg>

      {/* Texture scanline optique ultra-fine (desktop/TV pour soulager le rasterizer mobile) */}
      <div className="ada-scanlines absolute inset-0 hidden opacity-[0.14] lg:block" aria-hidden="true" />

      {/* Vignettage périphérique pour faire ressortir la sphère et les cartes */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 49%, transparent 34%, rgba(2, 5, 9, 0.56) 80%, rgba(1, 3, 6, 0.88) 100%)',
        }}
        aria-hidden="true"
      />
    </div>
  );
}
