/** What the note says: a checklist or prose (in the reading serif), its recording and photos. */
import { Suspense, lazy } from 'react'
import { CheckSquare, Square } from 'lucide-react'
import type { Memory } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { NoteAudioButton } from './NoteAudioButton'

const MarkdownRenderer = lazy(() =>
  import('../ui/MarkdownRenderer').then(m => ({ default: m.MarkdownRenderer }))
)

export function NoteBody({ memory }: { memory: Memory }) {
  const updateChecklistItems = useMemoryStore((s) => s.updateChecklistItems)
  const items = memory.checklist_items

  return (
    <div className="mb-8">
      {items && items.length > 0 ? (
        <div className="flex flex-col gap-2">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => updateChecklistItems(memory.id, items.map((i) => (i.id === item.id ? { ...i, checked: !i.checked } : i)))}
              className="flex items-start gap-3 text-left w-full group py-0.5"
            >
              {item.checked
                ? <CheckSquare className="h-5 w-5 flex-shrink-0 mt-0.5" style={{ color: 'var(--peach)' }} />
                : <Square className="h-5 w-5 flex-shrink-0 mt-0.5" style={{ color: 'var(--mut)' }} />}
              <span
                className="text-base"
                style={{ color: item.checked ? 'var(--mut)' : 'var(--txt)', textDecoration: item.checked ? 'line-through' : 'none' }}
              >
                {item.text}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <Suspense
          fallback={
            <p
              className="text-[17px] leading-[1.65] whitespace-pre-wrap"
              style={{ color: 'var(--txt)', fontFamily: 'var(--brand-font-reading)' }}
            >
              {memory.body}
            </p>
          }
        >
          <MarkdownRenderer
            content={memory.body}
            className="text-[17px] leading-[1.65]"
            style={{ color: 'var(--txt)', fontFamily: 'var(--brand-font-reading)' }}
          />
        </Suspense>
      )}
      {memory.audio_path && <div className="mt-4"><NoteAudioButton memoryId={memory.id} hasAudio /></div>}
      {memory.image_urls && memory.image_urls.length > 0 && (
        <div className={`mt-4 grid gap-4 ${memory.image_urls.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {memory.image_urls.map((url, i) => (
            <div key={i} className="aspect-[4/3] rounded-xl overflow-hidden bg-[var(--raised)]" style={{ border: '1px solid var(--edge)' }}>
              <img
                src={url}
                alt={`Attachment ${i + 1}`}
                loading="lazy"
                decoding="async"
                onError={e => {
                  const parent = e.currentTarget.parentElement
                  if (parent) parent.style.display = 'none'
                }}
                className="w-full h-full object-cover"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
