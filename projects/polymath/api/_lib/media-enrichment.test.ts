import { describe, it, expect } from 'vitest'
import { scoreCandidate } from './wiki-lookup'
import { tidyLead, premiseFrom, genreTags, runtimeOf, yearOf, filmLinks, kindFor } from './media-enrichment'

const page = (title: string, description: string, extract = '') => ({ title, description, extract })

describe('scoreCandidate: the right page of the right kind', () => {
    it('refuses a page of the wrong kind', () => {
        expect(scoreCandidate('After life', page('Afterlife', 'Postulated continued existence after death'), 'film')).toBe(0)
        expect(scoreCandidate('Northern soul: still burning', page('A Northern Soul', '1995 album by The Verve'), 'film')).toBe(0)
    })

    it('takes an exact title of the right kind', () => {
        expect(scoreCandidate('La haine', page('La Haine', '1995 film by Mathieu Kassovitz'), 'film')).toBeGreaterThan(10)
    })

    it('refuses a near-miss title', () => {
        expect(scoreCandidate('Most beautiful girl in the room', page('The Most Beautiful Girl in the World (Prince song)', '1994 single by Prince'), 'music')).toBe(0)
        expect(scoreCandidate('How to change your mind', page('Change Your Mind (Steven Universe)', 'Episode of a television series'), 'film')).toBe(0)
    })

    it('accepts a title plus the artist they named', () => {
        expect(scoreCandidate('Gold - Spandau ballet', page('Gold (Spandau Ballet song)', '1983 single by Spandau Ballet'), 'music')).toBeGreaterThan(5)
    })

    it('never takes a disambiguation page', () => {
        expect(scoreCandidate('Gold', page('Gold (disambiguation)', 'Topics referred to by the same term'), 'generic')).toBe(0)
    })
})

describe('text helpers', () => {
    it('drops pronunciation brackets', () => {
        expect(tidyLead("La Haine (French pronunciation: [la ɛn], lit. 'Hatred') is a 1995 film.")).toBe('La Haine is a 1995 film.')
    })

    it('takes the set-up from a Premise section, never a Plot section', () => {
        expect(premiseFrom('Lead.\n\n== Premise ==\nA doctor starts a long shift in a busy emergency room in Pittsburgh.\nMore.\n\n== Cast ==\nX'))
            .toBe('A doctor starts a long shift in a busy emergency room in Pittsburgh.')
        expect(premiseFrom('Lead.\n\n== Plot ==\nThe film opens with a long shot of the city at night and then the ending.')).toBeUndefined()
    })

    it('tidies genre names', () => {
        expect(genreTags(['drama film', 'comedy television series', 'Drama', 'action-adventure game'])).toEqual(['Drama', 'Comedy', 'Action-adventure'])
    })
})

describe('wikidata facts', () => {
    const claim = (value: unknown) => [{ mainsnak: { datavalue: { value } } }]
    it('reads year and runtime', () => {
        const claims = { P577: claim({ time: '+1995-05-31T00:00:00Z' }), P2047: claim({ amount: '+98', unit: 'http://www.wikidata.org/entity/Q7727' }) }
        expect(yearOf(claims, 'P577')).toBe('1995')
        expect(runtimeOf(claims)).toBe('98 min')
    })

    it('links a film to Letterboxd and IMDb, a TV show to IMDb', () => {
        const claims = { P6127: claim('la-haine'), P345: claim('tt0113247') }
        expect(filmLinks('La Haine', claims, false, 'https://en.wikipedia.org/wiki/La_Haine').map(l => l.href))
            .toEqual(['https://letterboxd.com/film/la-haine/', 'https://www.imdb.com/title/tt0113247/', 'https://en.wikipedia.org/wiki/La_Haine'])
        expect(filmLinks('X', claims, true, 'w').map(l => l.label)).toEqual(['IMDb', 'Wikipedia'])
    })

    it('maps list types to kinds', () => {
        expect(kindFor('movie')).toBe('film')
        expect(kindFor('tech')).toBe('generic')
    })
})
