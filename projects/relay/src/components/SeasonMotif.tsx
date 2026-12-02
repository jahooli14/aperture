import type { MonthThemeConfig } from '../lib/calendar'

export function SeasonMotif({
  motif,
  size = 18,
  className = '',
}: {
  motif: MonthThemeConfig['motif']
  size?: number
  className?: string
}) {
  switch (motif) {
    case 'pine':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
          <path d="M12 2l1.2 3.2L16.5 6l-2.6 2 .8 3.2L12 9.4 9.3 11.2l.8-3.2-2.6-2 3.3-.8L12 2z" strokeLinejoin="round" />
          <path d="M12 11v11M8 16l4-3 4 3M6.5 20l5.5-4 5.5 4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'frost':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
          <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1" strokeLinecap="round" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'blossom':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
          <path d="M12 21V11" strokeLinecap="round" />
          <path d="M12 15c-4 0-6-2.5-6-6 3.5 0 6 2 6 6z" strokeLinejoin="round" />
          <path d="M12 12c4 0 6-2.5 6-6-3.5 0-6 2-6 6z" strokeLinejoin="round" />
          <circle cx="12" cy="6" r="2" />
        </svg>
      )
    case 'sun':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" strokeLinecap="round" />
        </svg>
      )
    case 'leaf':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
          <path d="M5 20C5 11 11 5 20 4c-1 9-7 15-15 16z" strokeLinejoin="round" />
          <path d="M5 20c3-3 7-7 11-11" strokeLinecap="round" />
        </svg>
      )
    case 'quill':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
          <path d="M19 4c-5 0-11 4-13 11l-2 5 5-2c7-2 11-8 10-14z" strokeLinejoin="round" />
          <path d="M6 15l4 4" strokeLinecap="round" />
        </svg>
      )
  }
}
