import { describe, it, expect } from 'vitest'
import { itemLinks, needsReEnrich } from './itemLinks'

describe('itemLinks', () => {
    it('uses stored links when present', () => {
        const links = [{ label: 'Letterboxd', href: 'https://letterboxd.com/film/la-haine/' }]
        expect(itemLinks('La haine', { links }, 'film')).toEqual(links)
    })

    it('sends an old book to Goodreads, not Wikipedia', () => {
        expect(itemLinks('Piranesi', { link: 'https://en.wikipedia.org/wiki/X', author: 'Susanna Clarke' }, 'book'))
            .toEqual([{ label: 'Goodreads', href: 'https://www.goodreads.com/search?q=Piranesi%20Susanna%20Clarke' }])
    })

    it('gives an old film Letterboxd plus its Wikipedia page', () => {
        const out = itemLinks('La haine', { link: 'https://en.wikipedia.org/wiki/La_Haine' }, 'film')
        expect(out.map(l => l.label)).toEqual(['Letterboxd', 'Wikipedia'])
    })

    it('ignores links that are not https', () => {
        expect(itemLinks('x', { links: [{ label: 'Bad', href: 'javascript:alert(1)' }] }, 'generic')).toEqual([])
    })
})

describe('needsReEnrich', () => {
    it('re-runs old lookups but never quotes', () => {
        expect(needsReEnrich({ source: 'wikipedia' }, 'film')).toBe(true)
        expect(needsReEnrich({ enrich_v: 2 }, 'film')).toBe(false)
        expect(needsReEnrich({ book_v: 2 }, 'book')).toBe(false)
        expect(needsReEnrich({}, 'quote')).toBe(false)
    })
})
