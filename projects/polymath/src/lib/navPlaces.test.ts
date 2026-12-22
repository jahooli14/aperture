import { describe, it, expect } from 'vitest'
import { headerFor, PLACES } from './navPlaces'

describe('headerFor', () => {
  it('names the four top-level pages with no back link', () => {
    expect(headerFor('/')).toMatchObject({ label: 'Today', backTo: null, place: 'today' })
    expect(headerFor('/projects')).toMatchObject({ label: 'Projects', backTo: null })
    expect(headerFor('/memories')).toMatchObject({ label: 'Notes', backTo: null })
    expect(headerFor('/lists')).toMatchObject({ label: 'Likes', backTo: null })
  })

  it('turns into a back link on deeper pages', () => {
    expect(headerFor('/projects/abc')).toMatchObject({ label: 'Projects', backTo: '/projects' })
    expect(headerFor('/lists/xyz')).toMatchObject({ label: 'Likes', backTo: '/lists' })
    expect(headerFor('/reading')).toMatchObject({ label: 'Likes', backTo: '/lists' })
  })

  it('hides in the reader, onboarding and login', () => {
    expect(headerFor('/reading/123').hidden).toBe(true)
    expect(headerFor('/onboarding').hidden).toBe(true)
    expect(headerFor('/login').hidden).toBe(true)
    expect(headerFor('/reading').hidden).toBe(false)
  })

  it('settings and search have a back link to Today and are not one of the four places', () => {
    expect(headerFor('/settings')).toMatchObject({ label: 'Today', place: null, backTo: '/' })
    expect(headerFor('/search')).toMatchObject({ label: 'Today', place: null, backTo: '/' })
  })

  it('has exactly four places with distinct paths', () => {
    expect(new Set(PLACES.map(p => p.path)).size).toBe(4)
  })
})
