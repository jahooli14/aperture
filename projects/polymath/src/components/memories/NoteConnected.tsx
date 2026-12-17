/** Notes this one is linked to, as plain dividered rows. */
import type { BridgeWithMemories } from '../../types'

export function NoteConnected({ bridges, memoryId, onOpen }: { bridges: BridgeWithMemories[]; memoryId: string; onOpen: (id: string) => void }) {
  if (bridges.length === 0) return null
  return (
    <section className="mb-6">
      <p className="text-[13px] font-semibold mb-1" style={{ color: 'var(--brand-text-secondary)' }}>Connected notes</p>
      <ul>
        {bridges.map((bridge) => {
          const other = bridge.memory_a.id === memoryId ? bridge.memory_b : bridge.memory_a
          return (
            <li key={bridge.id} className="border-b" style={{ borderColor: 'var(--edge)' }}>
              <button onClick={() => onOpen(other.id)} className="block w-full text-left py-3 min-h-[44px]">
                <p className="text-[15px] font-semibold truncate" style={{ color: 'var(--brand-text-primary)' }}>{other.title}</p>
                <p className="text-[13px] line-clamp-1" style={{ color: 'var(--brand-text-muted)' }}>{other.body}</p>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
