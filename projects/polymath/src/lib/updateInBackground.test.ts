import { describe, expect, it, vi } from 'vitest'
import { failedToast, saveUpdateInBackground, updateToast } from './updateInBackground'

describe('updateToast', () => {
  it('says what changed, plainly', () => {
    expect(updateToast('The book', { ticked: ['Chapter 2'], changed: true }, false).description).toBe('Ticked off: Chapter 2. Threads updated.')
    expect(updateToast('The book', {}, false)).toEqual({ title: 'Saved to The book', description: undefined, variant: 'success', offerDone: false })
  })
  it('offers to finish only a project that ends', () => {
    expect(updateToast('Coaster', { project_done: true }, false).offerDone).toBe(true)
    expect(updateToast('Mixes', { project_done: true }, true).offerDone).toBe(false)
  })
})

describe('saveUpdateInBackground', () => {
  const deps = (post: () => Promise<object>) => ({ post, keepDraft: vi.fn(), clearDraft: vi.fn(), refresh: vi.fn(), toast: vi.fn() })
  it('keeps the words until the server has them', async () => {
    const d = deps(async () => ({ changed: false }))
    await saveUpdateInBackground('Did it', 'Coaster', false, d)
    expect(d.keepDraft).toHaveBeenCalledWith('Did it')
    expect(d.clearDraft).toHaveBeenCalled()
    expect(d.refresh).toHaveBeenCalled()
  })
  it('never throws, and never clears the words on a failure', async () => {
    const d = deps(async () => { throw new Error('down') })
    await saveUpdateInBackground('Did it', 'Coaster', false, d, () => false)
    expect(d.clearDraft).not.toHaveBeenCalled()
    expect(d.toast).toHaveBeenCalledWith(failedToast('Coaster', false))
  })
})
