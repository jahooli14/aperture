import { useId } from 'react';

interface PupilsLogoProps {
  size?: number;
  className?: string;
}

/**
 * Pupils brand mark — a warm linen squircle framing a real blue eye
 * with a subtle world within the iris.
 */
export function PupilsLogo({ size = 36, className = '' }: PupilsLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `pupils-bg-${uid}`;
  const scleraId = `pupils-sclera-${uid}`;
  const irisId = `pupils-iris-${uid}`;
  const lidShadowId = `pupils-lid-${uid}`;
  const worldId = `pupils-world-${uid}`;
  const eyeClipId = `pupils-eye-clip-${uid}`;
  const irisClipId = `pupils-iris-clip-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FAF7F2" />
          <stop offset="100%" stopColor="#EDE4D5" />
        </linearGradient>

        <linearGradient id={scleraId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#DCE4EC" />
          <stop offset="28%" stopColor="#FFFFFF" />
          <stop offset="85%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EAECEF" />
        </linearGradient>

        <radialGradient id={irisId} cx="48%" cy="46%" r="54%">
          <stop offset="0%" stopColor="#4AA8E8" />
          <stop offset="45%" stopColor="#2271B3" />
          <stop offset="80%" stopColor="#144A7C" />
          <stop offset="100%" stopColor="#0C2E52" />
        </radialGradient>

        <linearGradient id={lidShadowId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#091C32" stopOpacity="0.34" />
          <stop offset="42%" stopColor="#091C32" stopOpacity="0" />
        </linearGradient>

        <linearGradient id={worldId} x1="20%" y1="10%" x2="80%" y2="90%">
          <stop offset="0%" stopColor="#9BEBD8" stopOpacity="0.72" />
          <stop offset="55%" stopColor="#58C7B6" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#3BA39C" stopOpacity="0.45" />
        </linearGradient>

        <clipPath id={eyeClipId}>
          <path d="M 22 102 C 52 52, 148 52, 178 102 C 148 148, 52 148, 22 102 Z" />
        </clipPath>

        <clipPath id={irisClipId}>
          <circle cx="100" cy="100" r="44" />
        </clipPath>
      </defs>

      <rect width="200" height="200" rx="44" fill={`url(#${bgId})`} />
      <rect x="2" y="2" width="196" height="196" rx="42" fill="none" stroke="#DFD4C3" strokeWidth="2" />

      <g clipPath={`url(#${eyeClipId})`}>
        <rect x="18" y="46" width="164" height="108" fill={`url(#${scleraId})`} />

        <g clipPath={`url(#${irisClipId})`}>
          <circle cx="100" cy="100" r="44" fill={`url(#${irisId})`} />

          <g stroke="#7FD0FF" strokeWidth="1.1" strokeOpacity="0.16" strokeLinecap="round">
            <line x1="100" y1="58" x2="100" y2="78" />
            <line x1="121" y1="63" x2="111" y2="81" />
            <line x1="136" y1="79" x2="119" y2="89" />
            <line x1="142" y1="100" x2="122" y2="100" />
            <line x1="136" y1="121" x2="119" y2="111" />
            <line x1="121" y1="137" x2="111" y2="119" />
            <line x1="100" y1="142" x2="100" y2="122" />
            <line x1="79" y1="137" x2="89" y2="119" />
            <line x1="64" y1="121" x2="81" y2="111" />
            <line x1="58" y1="100" x2="78" y2="100" />
            <line x1="64" y1="79" x2="81" y2="89" />
            <line x1="79" y1="63" x2="89" y2="81" />
          </g>

          <path
            d="M 62 84 C 68 74, 82 70, 89 77 C 94 82, 87 90, 82 95 C 77 100, 84 108, 79 116 C 74 123, 64 118, 60 107 C 57 98, 58 90, 62 84 Z"
            fill={`url(#${worldId})`}
          />
          <path
            d="M 114 70 C 125 69, 136 78, 138 90 C 140 99, 132 103, 126 100 C 121 97, 120 90, 114 86 C 109 82, 108 71, 114 70 Z"
            fill={`url(#${worldId})`}
          />
          <path
            d="M 118 110 C 127 108, 135 115, 131 124 C 127 132, 114 134, 109 127 C 105 121, 111 112, 118 110 Z"
            fill={`url(#${worldId})`}
          />
          <path
            d="M 88 124 C 95 121, 104 125, 102 132 C 100 138, 88 139, 84 133 C 82 129, 84 126, 88 124 Z"
            fill={`url(#${worldId})`}
          />

          <path
            d="M 56 103 Q 100 116 144 103"
            fill="none"
            stroke="#B4F0E6"
            strokeWidth="1.2"
            strokeOpacity="0.28"
          />
          <path
            d="M 66 77 Q 100 88 134 77"
            fill="none"
            stroke="#B4F0E6"
            strokeWidth="1"
            strokeOpacity="0.22"
          />

          <circle cx="100" cy="100" r="43" fill="none" stroke="#0B2A4A" strokeWidth="3" />
        </g>

        <rect x="18" y="46" width="164" height="60" fill={`url(#${lidShadowId})`} />
        <circle cx="100" cy="100" r="16.5" fill="#0B121C" />

        <path
          d="M 107 82 C 114 81, 120 86, 119 93 C 118 96, 114 96, 112 94 C 109 91, 106 87, 107 82 Z"
          fill="#FFFFFF"
          opacity="0.92"
        />
        <circle cx="88" cy="111" r="2.8" fill="#FFFFFF" opacity="0.55" />
      </g>

      <path
        d="M 21 102 C 51 51, 149 51, 179 102"
        fill="none"
        stroke="#262D38"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path
        d="M 24 103 C 54 147, 146 147, 176 103"
        fill="none"
        stroke="#9A9287"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
