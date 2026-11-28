import { describe, it, expect } from 'vitest'
import { stageOf, materialLeads, photosOf, entriesOf, shortDate, type SpaceData, type SpaceNote } from './projectSpaceOps'
import type { ProjectOutput } from './projectOutputsOps'

const note = (over: Partial<SpaceNote>): SpaceNote => ({ id: 'n', text: '', at: '2026-11-01T10:00:00Z', images: [], links: [], voice: false, ...over })
const made = (over: Partial<ProjectOutput>): ProjectOutput => ({
  id: 'o', project_id: 'p', kind: 'image', title: null, note: null, link: null, link_meta: null,
  made_on: '2026-10-01', created_at: '2026-11-20T00:00:00Z', number: 1, url: 'https://x/o.jpg', ...over,
})

describe('stageOf', () => {
  it('reads metadata.stage first', () => expect(stageOf({ status: 'active', metadata: { stage: 'idea' } })).toBe('idea'))
  it('ignores a stage it does not know', () => expect(stageOf({ status: 'dormant', metadata: { stage: 'wild' } })).toBe('idea'))
  it('falls back on status', () => {
    expect(stageOf({ status: 'completed' })).toBe('done')
    expect(stageOf({ status: 'active', is_priority: true })).toBe('active')
    expect(stageOf({ status: 'active' })).toBe('build')
  })
  it('leads with material for ideas and the build list only', () => {
    expect(materialLeads('idea')).toBe(true)
    expect(materialLeads('build')).toBe(true)
    expect(materialLeads('active')).toBe(false)
    expect(materialLeads('done')).toBe(false)
  })
})

describe('photosOf', () => {
  it('mixes note photos and made pieces, newest first, made pieces by the day made', () => {
    const data: SpaceData = {
      notes: [note({ id: 'a', at: '2026-11-10T00:00:00Z', images: ['https://x/1.jpg', 'https://x/2.jpg'] })],
      made: [made({ id: 'm', made_on: '2026-11-15' })],
      made_available: true,
    }
    expect(photosOf(data).map(p => p.key)).toEqual(['made:m', 'a:0', 'a:1'])
  })
})

describe('entriesOf', () => {
  it('puts a link note on its link card and keeps words-only notes as notes', () => {
    const data: SpaceData = {
      notes: [
        note({ id: 'l', at: '2026-11-03T00:00:00Z', text: 'Like this staircase', links: [{ url: 'https://a.com/x', domain: 'a.com' }] }),
        note({ id: 't', at: '2026-11-02T00:00:00Z', text: 'The stairs creak' }),
        note({ id: 'p', at: '2026-11-04T00:00:00Z', images: ['https://x/1.jpg'] }),
      ],
      made: [], made_available: false,
    }
    const e = entriesOf(data)
    expect(e.map(x => x.key)).toEqual(['l:link:0', 't'])
    expect(e[0].kind === 'link' && e[0].words).toBe('Like this staircase')
  })
  it('shows a long note once and each of its links once', () => {
    const long = 'x'.repeat(400)
    const e = entriesOf({ notes: [note({ id: 'n', text: long, links: [{ url: 'https://a.com', domain: 'a.com' }] })], made: [], made_available: false })
    expect(e.map(x => x.kind)).toEqual(['note', 'link'])
  })
})

describe('shortDate', () => {
  it('drops the year for this year', () => expect(shortDate('2026-11-12T10:00:00Z', new Date('2026-11-28'))).toBe('12 Nov'))
  it('keeps it for another', () => expect(shortDate('2024-03-02T10:00:00Z', new Date('2026-11-28'))).toBe('2 Mar 2024'))
})
