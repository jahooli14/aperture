import type { Project } from '../../types'

export type MediumKind = 'painting' | 'woodwork' | 'audio' | 'writing' | 'studio'

const MEDIUM_LABEL: Record<MediumKind, string> = {
  painting: 'PAINTING',
  woodwork: 'WOODWORK',
  audio: 'AUDIO',
  writing: 'WRITING',
  studio: 'STUDIO',
}

export function inferProjectMedium(
  project: Pick<Project, 'title' | 'description' | 'type' | 'metadata'>
): { kind: MediumKind; label: string } {
  const tags = Array.isArray(project.metadata?.tags) ? project.metadata.tags.join(' ') : ''
  const haystack = `${project.title} ${tags} ${project.description ?? ''} ${project.type ?? ''}`.toLowerCase()
  let kind: MediumKind = 'studio'
  if (/\b(paint|painting|canvas|glass|colou?r|brush|qr|mural|sketch|print|drawing)\b/.test(haystack)) {
    kind = 'painting'
  } else if (/\b(wood|woodwork|table|willow|oak|timber|toy|carve|joinery|shelf|furniture|lathe)\b/.test(haystack)) {
    kind = 'woodwork'
  } else if (/\b(audio|dj|mix|music|sound|podcast|synth|track|vinyl|beat|mixtape)\b/.test(haystack)) {
    kind = 'audio'
  } else if (/\b(writ|writing|essay|book|zine|journal|poem|story|letter|notes?)\b/.test(haystack)) {
    kind = 'writing'
  }
  return { kind, label: MEDIUM_LABEL[kind] }
}

export function MediumSvg({ kind, className }: { kind: MediumKind; className?: string }) {
  const svgClass = className ?? 'w-full h-full max-w-[230px]'

  switch (kind) {
    case 'painting':
      return (
        <svg viewBox="0 0 220 72" className={svgClass} fill="none" aria-hidden="true">
          {/* Second risograph plate (registration offset) */}
          <g transform="translate(2.5, 2.5)">
            <rect x="20" y="14" width="54" height="44" rx="4" fill="rgba(247, 243, 234, 0.55)" stroke="rgba(17, 21, 42, 0.12)" strokeWidth="1.6" />
            <circle cx="56" cy="29" r="5" fill="rgba(17, 21, 42, 0.12)" />
            <path d="M98 48 C118 24, 140 54, 162 24 C174 10, 192 34, 206 20" stroke="rgba(247, 243, 234, 0.55)" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="122" cy="22" r="6" fill="rgba(247, 243, 234, 0.55)" />
            <circle cx="182" cy="48" r="8" fill="rgba(17, 21, 42, 0.12)" />
          </g>
          {/* Primary ink plate */}
          <rect x="20" y="14" width="54" height="44" rx="4" stroke="#11152a" strokeWidth="1.6" />
          <rect x="26" y="20" width="42" height="24" rx="2" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 2.5" />
          <circle cx="56" cy="29" r="5" fill="#11152a" fillOpacity="0.18" stroke="#11152a" strokeWidth="1.2" />
          <path d="M98 48 C118 24, 140 54, 162 24 C174 10, 192 34, 206 20" stroke="#11152a" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="122" cy="22" r="6" fill="#11152a" fillOpacity="0.14" />
          <circle cx="182" cy="48" r="8" stroke="#11152a" strokeWidth="1.3" strokeDasharray="2 3" />
        </svg>
      )
    case 'woodwork':
      return (
        <svg viewBox="0 0 220 72" className={svgClass} fill="none" aria-hidden="true">
          {/* Second risograph plate (registration offset) */}
          <g transform="translate(2.5, 2.5)">
            <circle cx="48" cy="36" r="22" fill="rgba(247, 243, 234, 0.55)" stroke="rgba(17, 21, 42, 0.12)" strokeWidth="1.5" />
            <circle cx="48" cy="36" r="14" fill="rgba(17, 21, 42, 0.12)" />
            <path d="M92 24 H196 M92 36 H184 M92 48 H202" stroke="rgba(247, 243, 234, 0.55)" strokeWidth="3" strokeLinecap="round" />
            <path d="M126 16 V56 M166 16 V56" stroke="rgba(17, 21, 42, 0.12)" strokeWidth="1.6" />
          </g>
          {/* Primary ink plate */}
          <circle cx="48" cy="36" r="22" stroke="#11152a" strokeWidth="1.5" />
          <circle cx="48" cy="36" r="14" stroke="#11152a" strokeWidth="1.2" strokeDasharray="4 3" />
          <circle cx="48" cy="36" r="6" fill="#11152a" fillOpacity="0.16" stroke="#11152a" strokeWidth="1.2" />
          <path d="M92 24 H196 M92 36 H184 M92 48 H202" stroke="#11152a" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M126 16 V56 M166 16 V56" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 3" strokeOpacity="0.6" />
        </svg>
      )
    case 'audio':
      return (
        <svg viewBox="0 0 220 72" className={svgClass} fill="none" aria-hidden="true">
          {/* Second risograph plate (registration offset) */}
          <g transform="translate(2.5, 2.5)">
            <circle cx="46" cy="36" r="22" fill="rgba(247, 243, 234, 0.55)" stroke="rgba(17, 21, 42, 0.12)" strokeWidth="1.6" />
            <circle cx="46" cy="36" r="11" fill="rgba(17, 21, 42, 0.12)" />
            <path d="M94 36 V36 M106 24 V48 M118 16 V56 M130 28 V44 M142 18 V54 M154 26 V46 M166 20 V52 M178 30 V42 M190 22 V50" stroke="rgba(247, 243, 234, 0.55)" strokeWidth="3.2" strokeLinecap="round" />
          </g>
          {/* Primary ink plate */}
          <circle cx="46" cy="36" r="22" stroke="#11152a" strokeWidth="1.6" />
          <circle cx="46" cy="36" r="11" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 2.5" />
          <circle cx="46" cy="36" r="3.5" fill="#11152a" />
          <path d="M94 36 V36 M106 24 V48 M118 16 V56 M130 28 V44 M142 18 V54 M154 26 V46 M166 20 V52 M178 30 V42 M190 22 V50" stroke="#11152a" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      )
    case 'writing':
      return (
        <svg viewBox="0 0 220 72" className={svgClass} fill="none" aria-hidden="true">
          {/* Second risograph plate (registration offset) */}
          <g transform="translate(2.5, 2.5)">
            <rect x="22" y="14" width="60" height="44" rx="5" fill="rgba(247, 243, 234, 0.55)" stroke="rgba(17, 21, 42, 0.12)" strokeWidth="1.5" />
            <path d="M112 50 L144 18 L156 30 L124 62 L108 64 Z" fill="rgba(17, 21, 42, 0.12)" />
            <path d="M168 38 C178 24, 192 48, 206 32" stroke="rgba(247, 243, 234, 0.55)" strokeWidth="3" strokeLinecap="round" />
          </g>
          {/* Primary ink plate */}
          <rect x="22" y="14" width="60" height="44" rx="5" stroke="#11152a" strokeWidth="1.5" />
          <path d="M32 26 H72 M32 35 H66 M32 44 H58" stroke="#11152a" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M112 50 L144 18 L156 30 L124 62 L108 64 Z" stroke="#11152a" strokeWidth="1.5" fill="#11152a" fillOpacity="0.1" />
          <path d="M168 38 C178 24, 192 48, 206 32" stroke="#11152a" strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 220 72" className={svgClass} fill="none" aria-hidden="true">
          {/* Second risograph plate (registration offset) */}
          <g transform="translate(2.5, 2.5)">
            <circle cx="44" cy="36" r="24" fill="rgba(247, 243, 234, 0.55)" />
            <circle cx="72" cy="36" r="24" fill="rgba(17, 21, 42, 0.12)" />
            <path
              d="M112 44 C128 22, 144 52, 160 28 C176 8, 192 48, 208 26"
              stroke="rgba(247, 243, 234, 0.55)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </g>
          {/* Primary ink plate */}
          <circle cx="44" cy="36" r="24" stroke="#11152a" strokeWidth="1.5" strokeDasharray="3 3" />
          <circle cx="72" cy="36" r="24" stroke="#11152a" strokeWidth="1.5" />
          <circle cx="58" cy="36" r="9" fill="#11152a" fillOpacity="0.14" />
          <path
            d="M112 44 C128 22, 144 52, 160 28 C176 8, 192 48, 208 26"
            stroke="#11152a"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <path
            d="M112 56 C128 34, 144 64, 160 40 C176 20, 192 60, 208 38"
            stroke="#11152a"
            strokeWidth="1.2"
            strokeOpacity="0.45"
            strokeLinecap="round"
          />
        </svg>
      )
  }
}

export interface MediumRisographMotifProps {
  project: Pick<Project, 'title' | 'description' | 'type' | 'metadata'>
  compact?: boolean
  showLabel?: boolean
  className?: string
}

export function MediumRisographMotif({
  project,
  compact = false,
  showLabel = false,
  className = '',
}: MediumRisographMotifProps) {
  const { kind, label } = inferProjectMedium(project)

  return (
    <div
      className={`w-full h-full relative overflow-hidden flex items-center ${
        showLabel ? 'justify-between gap-3' : 'justify-center'
      } ${compact ? 'px-3 py-2' : 'px-5 sm:px-6 py-3'} ${className}`.trim()}
      style={{
        background: 'rgba(255, 255, 255, 0.28)',
      }}
      aria-hidden="true"
    >
      <MediumSvg
        kind={kind}
        className={
          compact
            ? 'w-full h-full max-w-[200px]'
            : 'w-full h-full max-w-[260px] sm:max-w-[300px]'
        }
      />
      {showLabel && (
        <span
          className="text-[11px] uppercase tracking-[0.14em] font-semibold px-2.5 py-0.5 rounded-full flex-shrink-0"
          style={{
            fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
            background: 'rgba(17, 21, 42, 0.1)',
            color: '#11152a',
          }}
        >
          {label}
        </span>
      )}
    </div>
  )
}
