import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Memory } from '../types'

/** The thought(s) a project grew from. */
export function useSparkedBy(id: string | undefined): Memory[] {
  const [memories, setMemories] = useState<Memory[]>([])
  useEffect(() => {
    setMemories([])
    if (!id) return
    let cancelled = false
    const load = async () => {
      const { data: connections } = await supabase
        .from('connections')
        .select('source_id')
        .eq('target_type', 'project')
        .eq('target_id', id)
        .eq('connection_type', 'inspired_by')
        .eq('source_type', 'memory')
      if (cancelled) return
      if (!connections?.length) { setMemories([]); return }
      const memoryIds = connections.map((c: { source_id: string }) => c.source_id)
      const { data } = await supabase
        .from('memories')
        .select('id, title, body, created_at')
        .in('id', memoryIds)
      if (!cancelled) setMemories((data as Memory[]) || [])
    }
    load().catch(console.warn)
    return () => { cancelled = true }
  }, [id])
  return memories
}
