/** What kind of thing a project is, read off its words, for the header's little print motif. */
import type { Project } from '../../types'

export type MediumKind = 'painting' | 'woodwork' | 'audio' | 'writing' | 'studio'

const MEDIUM_LABEL: Record<MediumKind, string> = {
  painting: 'PAINTING',
  woodwork: 'WOODWORK',
  audio: 'AUDIO',
  writing: 'WRITING',
  studio: 'STUDIO',
}

export function inferProjectMedium(project: Project): { kind: MediumKind; label: string } {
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

export function RisographMotif({ kind }: { kind: MediumKind }) {
  switch (kind) {
    case 'painting':
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <rect x="12" y="10" width="48" height="42" rx="4" stroke="#11152a" strokeWidth="1.6" />
          <rect x="18" y="16" width="36" height="22" rx="2" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 2.5" />
          <circle cx="44" cy="25" r="4.5" fill="#11152a" fillOpacity="0.18" stroke="#11152a" strokeWidth="1.2" />
          <path d="M84 44 C106 20, 128 50, 152 20 C166 8, 186 30, 204 16" stroke="#11152a" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="176" cy="44" r="7" stroke="#11152a" strokeWidth="1.3" strokeDasharray="2 3" />
        </svg>
      )
    case 'woodwork':
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <circle cx="38" cy="32" r="20" stroke="#11152a" strokeWidth="1.5" />
          <circle cx="38" cy="32" r="12" stroke="#11152a" strokeWidth="1.2" strokeDasharray="4 3" />
          <circle cx="38" cy="32" r="5" fill="#11152a" fillOpacity="0.16" stroke="#11152a" strokeWidth="1.2" />
          <path d="M82 20 H196 M82 32 H184 M82 44 H202" stroke="#11152a" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M120 12 V52 M162 12 V52" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 3" strokeOpacity="0.6" />
        </svg>
      )
    case 'audio':
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <circle cx="38" cy="32" r="20" stroke="#11152a" strokeWidth="1.6" />
          <circle cx="38" cy="32" r="10" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 2.5" />
          <circle cx="38" cy="32" r="3" fill="#11152a" />
          <path d="M84 32 V32 M96 20 V44 M108 14 V50 M120 24 V40 M132 16 V48 M144 22 V42 M156 18 V46 M168 26 V38 M180 18 V46" stroke="#11152a" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      )
    case 'writing':
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <rect x="16" y="10" width="44" height="44" rx="4" stroke="#11152a" strokeWidth="1.5" />
          <path d="M24 22 H52 M24 30 H48 M24 38 H50 M24 46 H40" stroke="#11152a" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M84 44 L118 16 L132 30 L98 52 L80 54 Z" stroke="#11152a" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M150 48 H202" stroke="#11152a" strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <circle cx="42" cy="32" r="18" stroke="#11152a" strokeWidth="1.5" />
          <circle cx="62" cy="32" r="18" stroke="#11152a" strokeWidth="1.5" strokeDasharray="3.5 3" />
          <path d="M104 22 H198 M104 34 H182 M104 46 H166" stroke="#11152a" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )
  }
}
