import { describe, it, expect } from 'vitest'
import { splitTitleAuthor, goodreadsLink, cleanAbout, pickSubjects, pickDoc, briefOf } from './book-enrichment'

describe('book enrichment helpers', () => {
    it('splits "title by author"', () => {
        expect(splitTitleAuthor('Piranesi by Susanna Clarke')).toEqual({ title: 'Piranesi', author: 'Susanna Clarke' })
        expect(splitTitleAuthor('The last house on needless street')).toEqual({ title: 'The last house on needless street' })
    })

    it('links to Goodreads by ISBN, else by search', () => {
        expect(goodreadsLink('X', 'Y', '9781250812629')).toBe('https://www.goodreads.com/book/isbn/9781250812629')
        expect(goodreadsLink('Piranesi', 'Susanna Clarke')).toBe('https://www.goodreads.com/search?q=Piranesi%20Susanna%20Clarke')
    })

    it('cleans a blurb: html, link refs, shouted praise', () => {
        const raw = 'A NEW YORK TIMES BESTSELLER\n<p>A man lives in a <b>house</b>.</p>See [the site][1].\n\n[1]: https://x.y\n----------\nSee also: other'
        expect(cleanAbout(raw)).toBe('A man lives in a house.\n\nSee the site.')
    })

    it('cuts a long blurb at a sentence', () => {
        const long = 'One sentence here. '.repeat(60)
        const out = cleanAbout(long, 100)!
        expect(out.length).toBeLessThanOrEqual(100)
        expect(out.endsWith('.')).toBe(true)
    })

    it('keeps specific subjects only', () => {
        expect(pickSubjects(['American literature', 'Horror', 'Fiction', 'horror', 'Fiction, thrillers, general', 'Gothic', 'Crime'])).toEqual(['Horror', 'Gothic', 'Crime'])
    })

    it('picks the matching title and author', () => {
        const docs = [
            { title: 'Needless Things', author_name: ['A'] },
            { title: 'The Last House on Needless Street', author_name: ['Catriona Ward'] },
        ]
        expect(pickDoc(docs, 'the last house on needless street')?.author_name).toEqual(['Catriona Ward'])
    })

    it('briefs to the first sentence or two', () => {
        expect(briefOf('Short one.')).toBe('Short one.')
        expect(briefOf('First line here and it goes on a fair bit. ' + 'More words '.repeat(30))).toBe('First line here and it goes on a fair bit.')
    })
})

describe('blurb cleanup', () => {
    it('drops markdown and the "from the author of" pitch', () => {
        const raw = '**From the *New York Times* bestselling author of *Jonathan Strange*, a hypnotic new novel.**\n\nPiranesi\'s house is *no* ordinary building.'
        expect(cleanAbout(raw)).toBe('Piranesi\'s house is no ordinary building.')
    })
})
