import { useProjectStore } from '../stores/useProjectStore'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useListStore } from '../stores/useListStore'
import { startThingsMoving, resetStartThingsMoving } from './startThingsMoving'

/**
 * Loads a single clearly-tagged sample project + note + shelf item so a
 * brand-new user who skipped onboarding can try Update, StandingQuestion, and
 * Everything Else without permanently cluttering their corpus.
 */
export async function loadSampleStudio(): Promise<void> {
  const projectStore = useProjectStore.getState()
  const existing = projectStore.allProjects.find(
    (p) => (p.metadata as Record<string, unknown> | undefined)?.source === 'sample'
  )
  if (existing) {
    if (!existing.is_priority) {
      await projectStore.setPriority(existing.id).catch(() => {})
    }
    return
  }

  const project = await projectStore.createProject({
    title: 'Kitchen Table Radio — 30-min mix',
    description: 'Pulling together six tracks that feel like late-night rain and testing the transitions on headphones.',
    type: 'creative',
    status: 'active',
    metadata: {
      stage: 'active',
      is_shaped: false,
      source: 'sample',
    },
  })

  if (project?.id && !project.id.startsWith('temp-')) {
    await useMemoryStore
      .getState()
      .createMemory({
        title: 'Opening track for the radio mix',
        body: 'Start the mix with something warm and slightly crackly, then drop straight into the 118bpm bassline.',
        memory_type: 'quick-note',
        tags: ['sample'],
      })
      .catch(() => {})

    const listStore = useListStore.getState()
    await listStore.fetchLists().catch(() => {})
    const lists = useListStore.getState().lists
    let musicListId = lists.find((l) => l.type === 'music')?.id
    if (!musicListId) {
      musicListId = await listStore
        .createList({
          title: 'Records',
          type: 'music',
          description: 'Music worth keeping',
        })
        .catch(() => undefined)
    }
    if (musicListId) {
      await listStore
        .addListItem({
          list_id: musicListId,
          content: 'Khruangbin — Con Todo El Mundo',
          status: 'completed',
        })
        .catch(() => {})
    }

    resetStartThingsMoving()
    await startThingsMoving([project.id])
  }
}

export async function clearSampleStudio(): Promise<void> {
  const projectStore = useProjectStore.getState()
  const sampleProjects = projectStore.allProjects.filter(
    (p) => (p.metadata as Record<string, unknown> | undefined)?.source === 'sample'
  )
  for (const p of sampleProjects) {
    await projectStore.deleteProject(p.id).catch(() => {})
  }

  const memoryStore = useMemoryStore.getState()
  const sampleMemories = memoryStore.memories.filter((m) =>
    m.tags?.includes('sample')
  )
  for (const m of sampleMemories) {
    await memoryStore.deleteMemory(m.id).catch(() => {})
  }
}
