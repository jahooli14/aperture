import { describe, it, expect } from 'vitest'
import { stageOf, materialLeads, photosOf, entriesOf, shortDate, editedBody, withoutPhoto, withoutLatestUpdate, PHOTO_ONLY_BODY, type SpaceData, type SpaceNote } from './projectSpaceOps'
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

describe('editing a note on the project page', () => {
  const link = { url: 'https://example.com/a', domain: 'example.com' }
  it('keeps the links when the words change', () => {
    expect(editedBody({ images: [], links: [link] }, ' Good read ')).toBe('Good read\nhttps://example.com/a')
  })
  it('a photo with its words cleared keeps the photo-only marker', () => {
    expect(editedBody({ images: ['u1'], links: [] }, '  ')).toBe(PHOTO_ONLY_BODY)
  })
  it('nothing left is an empty body (the sheet deletes instead)', () => {
    expect(editedBody({ images: [], links: [] }, '')).toBe('')
  })
  it('taking one photo off keeps the rest, and the words', () => {
    expect(withoutPhoto({ text: 'Graham in Bosnia', images: ['a', 'b'], links: [] }, 'a')).toEqual({ images: ['b'], body: 'Graham in Bosnia' })
    expect(withoutPhoto({ text: 'Graham in Bosnia', images: ['a'], links: [] }, 'a')).toEqual({ images: [], body: 'Graham in Bosnia' })
  })
  it('taking the only photo off a wordless note leaves nothing: delete it', () => {
    expect(withoutPhoto({ text: '', images: ['a'], links: [] }, 'a')).toBeNull()
  })
})

describe('withoutLatestUpdate', () => {
  const upd = (id: string, at: string, update?: true) => ({ id, text: id, at, images: [], links: [], voice: false, ...(update ? { update } : {}) })
  it('drops only the newest Update note', () => {
    const data = { notes: [upd('a', '2026-12-01', true), upd('b', '2026-12-05', true), upd('c', '2026-12-06')], made: [], made_available: false }
    expect(withoutLatestUpdate(data).notes.map(n => n.id)).toEqual(['a', 'c'])
  })
  it('leaves a space with no Update alone', () => {
    const data = { notes: [upd('c', '2026-12-06')], made: [], made_available: false }
    expect(withoutLatestUpdate(data)).toBe(data)
  })
})

describe('withoutLatestUpdate with a double save', () => {
  const n = (id: string, at: string, text: string, update?: true) => ({ id, text, at, images: [], links: [], voice: true, ...(update ? { update } : {}) })
  it('drops both copies of one update saved twice, keeps older updates', () => {
    const data = { notes: [
      n('a', '2026-12-12T08:10:10Z', 'Rewriting each line that reads as AI, page 3 of 17', true),
      n('b', '2026-12-12T08:10:01Z', 'Rewriting each line that reads as AI, page 3 of 17', true),
      n('c', '2026-12-09T08:00:00Z', 'Finished chapter one', true),
    ], made: [], made_available: false }
    expect(withoutLatestUpdate(data).notes.map(x => x.id)).toEqual(['c'])
  })
  it('drops what was said a minute before it too: the brief shows both', () => {
    const data = { notes: [
      n('a', '2026-12-10T08:09:39Z', 'And just to be clear, the art for each track is stuff I already made', true),
      n('b', '2026-12-10T08:08:46Z', 'I have done mix eight, the first long mix', true),
      n('c', '2026-12-03T08:00:00Z', 'Picked the records for mix eight', true),
    ], made: [], made_available: false }
    expect(withoutLatestUpdate(data).notes.map(x => x.id)).toEqual(['c'])
  })
})
