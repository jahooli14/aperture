import { useId } from 'react';

interface PupilsLogoProps {
  size?: number;
  className?: string;
}

/**
 * Pupils brand mark — warm linen squircle framing a clear blue iris & pupil.
 */
export function PupilsLogo({ size = 36, className = '' }: PupilsLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `pupils-bg-${uid}`;
  const irisId = `pupils-iris-${uid}`;
  const innerId = `pupils-inner-${uid}`;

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
          <stop offset="100%" stopColor="#EFE7DA" />
        </linearGradient>

        <radialGradient id={irisId} cx="46%" cy="44%" r="54%">
          <stop offset="0%" stopColor="#5AA9E6" />
          <stop offset="48%" stopColor="#256FA8" />
          <stop offset="84%" stopColor="#174B78" />
          <stop offset="100%" stopColor="#0F3557" />
        </radialGradient>

        <radialGradient id={innerId} cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="#7BC4F8" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#174B78" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="200" height="200" rx="44" fill={`url(#${bgId})`} />
      <rect x="2" y="2" width="196" height="196" rx="42" fill="none" stroke="#DFD4C3" strokeWidth="2" />

      <path
        d="M 24 100 Q 100 32 176 100 Q 100 168 24 100 Z"
        fill="#FFFFFF"
        stroke="#1F242D"
        strokeWidth="6"
        strokeLinejoin="round"
      />

      <circle cx="100" cy="100" r="42" fill={`url(#${irisId})`} />
      <circle cx="100" cy="100" r="34" fill={`url(#${innerId})`} />
      <circle cx="100" cy="100" r="42" fill="none" stroke="#103352" strokeWidth="3" />
      <circle cx="100" cy="100" r="18" fill="#11161E" />

      <circle cx="114" cy="85" r="7.5" fill="#FFFFFF" />
      <circle cx="88" cy="111" r="3" fill="#FFFFFF" opacity="0.75" />
    </svg>
  );
}
