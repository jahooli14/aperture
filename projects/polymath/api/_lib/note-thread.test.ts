import { describe, it, expect, vi } from 'vitest'
import { noteSeedLine, canPullNote, startNoteThread, latestNoteThread, unopenedNoteFinds } from './note-thread'

describe('noteSeedLine', () => {
  it('prefers what they said over the tidied body', () => {
    expect(noteSeedLine({ id: 'n', body: 'Tidied.', orig_transcript: 'my nan kept every bus ticket' })).toBe('my nan kept every bus ticket')
  })
  it('cuts a long note at a sentence', () => {
    const long = 'Zebras are like dazzle ships, they break up the outline. ' + 'x '.repeat(200)
    expect(noteSeedLine({ id: 'n', body: long })).toBe('Zebras are like dazzle ships, they break up the outline.')
  })
})

describe('canPullNote', () => {
  it('lets an ordinary thought through', () => {
    expect(canPullNote({ id: 'n', body: 'My nan kept every bus ticket she ever had' }).ok).toBe(true)
  })
  it('refuses answers to the app, scraps and health', () => {
    expect(canPullNote({ id: 'n', body: 'I think it was the deadline really', tags: ['spark-response'] }).ok).toBe(false)
    expect(canPullNote({ id: 'n', body: 'milk' }).ok).toBe(false)
    expect(canPullNote({ id: 'n', body: 'Dad had a heart attack on Tuesday and is in hospital' }).ok).toBe(false)
  })
})


vi.mock('./mull-thread.js', () => ({
  THREAD_MEMORY: 6,
  loadFastThreadContext: async () => ({}),
  generateGroundedStep: async () => ({ step: { take: 'The Bell Punch Company rang a chime.', outside: 'x' } }),
}))
vi.mock('./fact-repeat.js', () => ({ fetchShownSparkTexts: async () => [] }))

/** A tiny fake of the supabase calls these functions make. */
function fake(rows: Record<string, any[]>) {
  const table = (name: string) => {
    let list = [...(rows[name] ?? [])]
    let patch: Record<string, unknown> | null = null
    let inserted: any = null
    const q: any = {
      select: () => q,
      eq: (k: string, v: unknown) => { list = list.filter(r => r[k] === v); return q },
      is: (k: string, v: unknown) => { list = list.filter(r => (r[k] ?? null) === v); return q },
      in: (k: string, v: unknown[]) => { list = list.filter(r => v.includes(r[k])); return q },
      gte: () => q, order: () => q,
      limit: (n: number) => { list = list.slice(0, n); return q },
      insert: (row: any) => { inserted = { id: 's1', ...row }; rows[name] = [...(rows[name] ?? []), inserted]; return q },
      update: (p: Record<string, unknown>) => { patch = p; return q },
      then: (res: (v: unknown) => void) => {
        if (patch) list.forEach(r => Object.assign(r, patch))
        res({ data: inserted ? [inserted] : list, error: null, count: list.length })
      },
    }
    return q
  }
  return { from: table } as any
}

describe('a note thread', () => {
  it('is never a take on Home, and shows a dot until opened', async () => {
    const rows: Record<string, any[]> = { memories: [{ id: 'm1', user_id: 'u', body: 'My nan kept every bus ticket she ever had' }], sparks: [] }
    const db = fake(rows)
    const out = await startNoteThread(db, 'u', 'm1')
    expect(out.ok).toBe(true)
    const saved = rows.sparks[0]
    expect(saved.answered_at).toBeTruthy()
    expect(saved.shown_at).toBeNull()
    expect(saved.subject_kind).toBe('note_thread')
    expect(await unopenedNoteFinds(db, 'u')).toEqual(['m1'])
    await latestNoteThread(db, 'u', 'm1')
    expect(await unopenedNoteFinds(db, 'u')).toEqual([])
  })
  it('never lights the dot for a deleted note', async () => {
    const rows: Record<string, any[]> = { memories: [], sparks: [{ id: 's9', user_id: 'u', subject_kind: 'note_thread', subject_id: 'gone', shown_at: null }] }
    expect(await unopenedNoteFinds(fake(rows), 'u')).toEqual([])
  })
})
