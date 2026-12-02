import type { SeasonThemeId } from '../lib/calendar'

const SNOW_FLAKES = [
  { left: '8%', delay: '0s', duration: '9s', size: 3 },
  { left: '19%', delay: '2.1s', duration: '11s', size: 2.5 },
  { left: '31%', delay: '4.5s', duration: '10s', size: 3.5 },
  { left: '46%', delay: '1.2s', duration: '12s', size: 2 },
  { left: '58%', delay: '3.4s', duration: '9.5s', size: 3 },
  { left: '72%', delay: '0.7s', duration: '11.5s', size: 2.5 },
  { left: '84%', delay: '5.1s', duration: '10.5s', size: 3 },
  { left: '93%', delay: '2.8s', duration: '8.8s', size: 2 },
]

/**
 * Full-bleed illustrated storybook backdrop rendered behind the doors on the
 * calendar board. Pure inline SVG + subtle CSS drift: zero network fetches,
 * crisp on retina screens, and tailored to every season of the year.
 */
export function SeasonScene({ theme }: { theme: SeasonThemeId }) {
  return (
    <div className="advent-scene" aria-hidden="true">
      {theme === 'advent' && <AdventLandscape />}
      {theme === 'winter' && <WinterLandscape />}
      {theme === 'spring' && <SpringLandscape />}
      {theme === 'summer' && <SummerLandscape />}
      {theme === 'autumn' && <AutumnLandscape />}
      {theme === 'classic' && <ClassicEngraving />}

      {(theme === 'advent' || theme === 'winter') && (
        <div className="snow-layer">
          {SNOW_FLAKES.map((f, i) => (
            <span
              key={i}
              className="snow-flake"
              style={{
                left: f.left,
                width: `${f.size}px`,
                height: `${f.size}px`,
                animationDelay: f.delay,
                animationDuration: f.duration,
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function AdventLandscape() {
  return (
    <svg
      viewBox="0 0 600 760"
      preserveAspectRatio="xMidYMid slice"
      className="h-full w-full"
      fill="none"
    >
      <defs>
        <radialGradient id="moonGlow" cx="82%" cy="10%" r="28%">
          <stop offset="0%" stopColor="#F5DDA0" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#F5DDA0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hearthGlow" cx="50%" cy="94%" r="36%">
          <stop offset="0%" stopColor="#F0B95B" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#F0B95B" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Warm moon halo & distant hearth glow */}
      <rect width="600" height="760" fill="url(#moonGlow)" />
      <rect width="600" height="760" fill="url(#hearthGlow)" />

      {/* Crescent moon */}
      <path
        d="M494 52a24 24 0 1 0 22 33 19 19 0 1 1-22-33z"
        fill="#F3D998"
        opacity="0.58"
      />

      {/* Twinkling Bethlehem & winter stars */}
      <g fill="#F6E2AC" opacity="0.65">
        <path d="M92 64l2.2 6.8 6.8 2.2-6.8 2.2-2.2 6.8-2.2-6.8-6.8-2.2 6.8-2.2z" />
        <path d="M268 42l1.6 4.8 4.8 1.6-4.8 1.6-1.6 4.8-1.6-4.8-4.8-1.6 4.8-1.6z" opacity="0.7" />
        <path d="M402 92l1.4 4.2 4.2 1.4-4.2 1.4-1.4 4.2-1.4-4.2-4.2-1.4 4.2-1.4z" opacity="0.55" />
        <circle cx="152" cy="96" r="1.6" />
        <circle cx="332" cy="76" r="1.4" />
        <circle cx="542" cy="118" r="1.8" />
        <circle cx="52" cy="142" r="1.3" />
        <circle cx="218" cy="134" r="1.2" />
      </g>

      {/* Subtle decorative pine garland arc at the top corners */}
      <g stroke="#E6C578" strokeWidth="1" opacity="0.22">
        <path d="M0 36 Q80 18 156 54" />
        <path d="M600 36 Q520 18 444 54" />
      </g>

      {/* Distant snowy mountain ridge */}
      <path
        d="M0 595 L88 532 L172 574 L276 508 L384 568 L482 518 L600 578 L600 760 L0 760 Z"
        fill="#0D1E18"
        opacity="0.65"
      />
      {/* Snow caps */}
      <path
        d="M276 508 L248 530 L264 528 L276 538 L292 526 L306 532 Z"
        fill="#E9E4D4"
        opacity="0.16"
      />
      <path
        d="M482 518 L458 536 L474 534 L484 543 L498 532 L510 537 Z"
        fill="#E9E4D4"
        opacity="0.14"
      />

      {/* Mid-ground rolling snowy hills */}
      <path
        d="M0 645 Q150 605 310 640 T600 628 L600 760 L0 760 Z"
        fill="#0A1813"
        opacity="0.82"
      />

      {/* Pine silhouettes along the bottom */}
      <g fill="#08130F" opacity="0.92">
        <path d="M36 690 L58 625 L80 690 Z M42 664 L58 614 L74 664 Z" />
        <path d="M84 705 L102 648 L120 705 Z" />
        <path d="M138 712 L152 668 L166 712 Z" />
        <path d="M446 706 L466 644 L486 706 Z M452 678 L466 632 L480 678 Z" />
        <path d="M502 698 L526 626 L550 698 Z M508 668 L526 612 L544 668 Z" />
        <path d="M558 714 L574 664 L590 714 Z" />
      </g>

      {/* Tiny warm storybook cottage in the snowy valley */}
      <g opacity="0.9">
        <path d="M272 698 L272 666 L326 666 L326 698 Z" fill="#0B1713" />
        <path d="M264 668 L299 642 L334 668 Z" fill="#12241D" stroke="#E8C97E" strokeOpacity="0.28" strokeWidth="1" />
        {/* Chimney & wisp of smoke */}
        <rect x="314" y="646" width="7" height="14" fill="#0B1713" />
        <path d="M318 644 Q322 634 316 624 Q312 616 320 606" stroke="#E9E4D4" strokeOpacity="0.22" strokeWidth="2" strokeLinecap="round" />
        {/* Warm glowing candlelit windows */}
        <rect x="281" y="675" width="9" height="10" rx="1" fill="#F2C464" opacity="0.88" />
        <rect x="307" y="675" width="9" height="10" rx="1" fill="#F2C464" opacity="0.82" />
        <rect x="295" y="681" width="7" height="17" rx="1" fill="#1C3128" />
      </g>
    </svg>
  )
}

function WinterLandscape() {
  return (
    <svg viewBox="0 0 600 760" preserveAspectRatio="xMidYMid slice" className="h-full w-full" fill="none">
      <defs>
        <linearGradient id="aurora" x1="0%" y1="0%" x2="100%" y2="35%">
          <stop offset="0%" stopColor="#8DBCE8" stopOpacity="0" />
          <stop offset="45%" stopColor="#9BC9F2" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#C8E1FA" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M0 110 Q180 40 360 120 T600 75 L600 220 Q400 175 220 230 T0 190 Z" fill="url(#aurora)" />
      <path d="M0 620 L130 540 L250 590 L410 515 L600 595 L600 760 L0 760 Z" fill="#0C1320" opacity="0.72" />
      <path d="M0 670 Q200 630 420 668 T600 650 L600 760 L0 760 Z" fill="#090F1A" opacity="0.88" />
    </svg>
  )
}

function SpringLandscape() {
  return (
    <svg viewBox="0 0 600 760" preserveAspectRatio="xMidYMid slice" className="h-full w-full" fill="none">
      <g stroke="#D9EAD3" strokeWidth="1.2" opacity="0.2">
        <path d="M0 90 Q95 60 165 115" />
        <path d="M600 110 Q505 70 430 130" />
        <circle cx="132" cy="96" r="5" />
        <circle cx="468" cy="106" r="5" />
      </g>
      <path d="M0 640 Q180 580 360 632 T600 608 L600 760 L0 760 Z" fill="#102119" opacity="0.7" />
      <path d="M0 690 Q240 650 480 688 T600 676 L600 760 L0 760 Z" fill="#0C1A14" opacity="0.85" />
    </svg>
  )
}

function SummerLandscape() {
  return (
    <svg viewBox="0 0 600 760" preserveAspectRatio="xMidYMid slice" className="h-full w-full" fill="none">
      <circle cx="490" cy="86" r="48" fill="#F2C879" opacity="0.14" />
      <circle cx="490" cy="86" r="24" fill="#F7D996" opacity="0.22" />
      <path d="M0 650 Q150 622 300 650 T600 644 L600 760 L0 760 Z" fill="#2A1A0E" opacity="0.7" />
      <path d="M0 695 Q160 675 320 695 T600 690 L600 760 L0 760 Z" fill="#1F130A" opacity="0.82" />
    </svg>
  )
}

function AutumnLandscape() {
  return (
    <svg viewBox="0 0 600 760" preserveAspectRatio="xMidYMid slice" className="h-full w-full" fill="none">
      <path d="M0 620 Q170 568 350 624 T600 598 L600 760 L0 760 Z" fill="#24110C" opacity="0.74" />
      <path d="M0 680 Q210 646 430 684 T600 668 L600 760 L0 760 Z" fill="#1B0D09" opacity="0.88" />
    </svg>
  )
}

function ClassicEngraving() {
  return (
    <svg viewBox="0 0 600 760" preserveAspectRatio="xMidYMid slice" className="h-full w-full" fill="none">
      <circle cx="300" cy="380" r="240" stroke="#E5ECF0" strokeOpacity="0.06" strokeWidth="1" strokeDasharray="4 6" />
      <circle cx="300" cy="380" r="160" stroke="#E5ECF0" strokeOpacity="0.06" strokeWidth="1" />
    </svg>
  )
}
