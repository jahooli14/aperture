/**
 * Book enrichment: what the book is about, who wrote it, and a Goodreads link.
 *
 * Open Library first (no key, real blurbs, author, year, pages, subjects),
 * Google Books only to fill gaps when GOOGLE_BOOKS_API_KEY is set (keyless
 * calls get a quota of 0). Never Wikipedia: its top search hit for a book is
 * often the author's page, so a novel was described by its author's bio.
 */

export interface BookMetadata {
    image?: string
    thumbnail?: string
    subtitle: string
    description?: string
    about?: string
    author?: string
    isbn?: string
    tags: string[]
    link: string
    links: { label: string; href: string }[]
    specs: Record<string, string | number>
    source: 'open-library' | 'google-books'
    book_v: number
    enrich_v: number
}

/** Bump to re-enrich book items saved by an older lookup. */
export const BOOK_ENRICH_VERSION = 2

const ABOUT_MAX = 700
const BRIEF_MAX = 160
const TIMEOUT_MS = 8000

const GENERIC_SUBJECTS = new Set([
    'fiction', 'american literature', 'english literature', 'british literature',
    'literature', 'novel', 'novels', 'general', 'fiction, general', 'large type books',
    'nyt:combined-print-and-e-book-fiction', 'open library staff picks', 'accessible book',
    'protected daisy', 'in library', 'lending library', 'reading level-grade 11',
])

/** "Title by Author" → { title, author }. */
export function splitTitleAuthor(raw: string): { title: string; author?: string } {
    const clean = raw.trim().replace(/\s+/g, ' ')
    const m = clean.match(/^(.+?)\s+(?:by|-|–|—)\s+(.+)$/i)
    if (m && m[1].length > 1 && m[2].length > 1) return { title: m[1], author: m[2] }
    return { title: clean }
}

/** ISBN goes straight to the book page; otherwise a search for title + author. */
export function goodreadsLink(title: string, author?: string, isbn?: string): string {
    if (isbn) return `https://www.goodreads.com/book/isbn/${isbn}`
    const q = [title, author].filter(Boolean).join(' ')
    return `https://www.goodreads.com/search?q=${encodeURIComponent(q)}`
}

/** A blurb fit to read: no HTML, no link refs, no shouted praise, cut at a sentence. */
export function cleanAbout(raw: string | undefined, max = ABOUT_MAX): string | undefined {
    if (!raw) return undefined
    let text = raw
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<[^>]*>/g, '')
        .replace(/\r/g, '')
        .replace(/\[([^\]]+)\]\[\d+\]/g, '$1')   // [text][1]
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')  // [text](url)
        .replace(/^\s*\[\d+\]:.*$/gm, '')        // [1]: url
        .split(/\n-{3,}\n/)[0]                    // drop "See also" trailers
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/(\*{1,3}|_{2,3})(?=\S)([^*_\n]+?)(?<=\S)\1/g, '$2')  // markdown emphasis
        .replace(/\*{1,3}/g, '')
        .split('\n').map(l => l.trim()).join('\n')

    // Drop leading lines of shouted marketing ("A NEW YORK TIMES BESTSELLER").
    const lines = text.split('\n')
    while (lines.length && (isShouted(lines[0]) || isPitch(lines[0]))) lines.shift()
    text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
    if (!text) return undefined
    if (text.length <= max) return text

    const cut = text.slice(0, max)
    const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'), cut.lastIndexOf('? '), cut.lastIndexOf('! '))
    if (lastStop > max * 0.5) return cut.slice(0, lastStop + 1).trim()
    return cut.slice(0, cut.lastIndexOf(' ')).trim() + '…'
}

/** "From the bestselling author of X, a new novel…" says nothing about the book. */
function isPitch(line: string): boolean {
    return /^(from the|by the)\b.{0,80}\b(author|creator|writer)s? of\b/i.test(line.trim()) && line.length < 260
}

function isShouted(line: string): boolean {
    const letters = line.replace(/[^A-Za-z]/g, '')
    if (letters.length === 0) return line.trim().length === 0
    return letters.length >= 8 && letters === letters.toUpperCase()
}

/** Short, specific subjects ("Horror", "Gothic"), not shelving noise. */
export function pickSubjects(subjects: string[] | undefined, n = 4): string[] {
    if (!subjects) return []
    const out: string[] = []
    for (const s of subjects) {
        const t = s.trim()
        const k = t.toLowerCase()
        if (!t || t.length > 24 || /--|[:=(]/.test(t) || GENERIC_SUBJECTS.has(k)) continue
        if (out.some(o => o.toLowerCase() === k)) continue
        out.push(t.charAt(0).toUpperCase() + t.slice(1))
        if (out.length >= n) break
    }
    return out
}

function normal(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Pick the result whose title matches best, then the one with most detail. */
export function pickDoc<T extends { title?: string; author_name?: string[] }>(docs: T[], title: string, author?: string): T | undefined {
    const want = normal(title)
    const wantAuthor = author ? normal(author) : ''
    const score = (d: T) => {
        const t = normal(d.title || '')
        let s = t === want ? 3 : t.startsWith(want) || want.startsWith(t) ? 2 : t.includes(want) ? 1 : 0
        if (wantAuthor && (d.author_name || []).some(a => normal(a).includes(wantAuthor) || wantAuthor.includes(normal(a)))) s += 2
        return s
    }
    let best: T | undefined
    let bestScore = -1
    for (const d of docs) {
        const s = score(d)
        if (s > bestScore) { best = d; bestScore = s }
    }
    return best
}

function preferIsbn13(isbns: string[] | undefined): string | undefined {
    if (!isbns?.length) return undefined
    // English-language editions first (978-0 / 978-1), so Goodreads lands on the edition people know.
    return isbns.find(i => /^978[01]\d{9}$/.test(i))
        || isbns.find(i => /^[01]\d{8}[\dX]$/.test(i))
        || isbns.find(i => /^97[89]\d{10}$/.test(i))
}

async function getJson(url: string): Promise<any | null> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
        const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
        if (!res.ok) return null
        return await res.json()
    } catch {
        return null
    } finally {
        clearTimeout(timer)
    }
}

interface Found {
    title?: string
    author?: string
    about?: string
    year?: string
    pages?: number
    publisher?: string
    isbn?: string
    subjects: string[]
    cover?: string
    thumb?: string
}

async function fromOpenLibrary(title: string, author?: string): Promise<Found | null> {
    const fields = 'key,title,author_name,first_publish_year,number_of_pages_median,subject,cover_i,isbn,publisher'
    const q = [title, author].filter(Boolean).join(' ')
    const data = await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=5&fields=${fields}`)
    const doc = pickDoc<any>(data?.docs || [], title, author)
    if (!doc) return null

    const work = doc.key ? await getJson(`https://openlibrary.org${doc.key}.json`) : null
    const desc = typeof work?.description === 'string' ? work.description : work?.description?.value

    return {
        title: doc.title,
        author: doc.author_name?.[0],
        about: cleanAbout(desc),
        year: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        pages: doc.number_of_pages_median || undefined,
        isbn: preferIsbn13(doc.isbn),
        subjects: pickSubjects(doc.subject || work?.subjects, 3),
        cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : undefined,
        thumb: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : undefined,
    }
}

async function fromGoogleBooks(title: string, author?: string): Promise<Found | null> {
    const key = process.env.GOOGLE_BOOKS_API_KEY
    if (!key) return null
    const q = `intitle:${title}` + (author ? `+inauthor:${author}` : '')
    const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=5&key=${key}`)
    const items: any[] = (data?.items || []).map((i: any) => ({ ...i.volumeInfo, author_name: i.volumeInfo?.authors }))
    const book = pickDoc<any>(items, title, author)
    if (!book) return null
    const https = (u?: string) => u?.replace(/^http:\/\//, 'https://')
    const isbn = (book.industryIdentifiers || []).find((x: any) => x.type === 'ISBN_13')?.identifier
        || (book.industryIdentifiers || []).find((x: any) => x.type === 'ISBN_10')?.identifier
    return {
        title: book.title,
        author: book.authors?.[0],
        about: cleanAbout(book.description),
        year: book.publishedDate?.split('-')[0],
        pages: book.pageCount || undefined,
        publisher: book.publisher,
        isbn,
        subjects: pickSubjects(book.categories, 3),
        cover: https(book.imageLinks?.large || book.imageLinks?.medium || book.imageLinks?.thumbnail),
        thumb: https(book.imageLinks?.thumbnail || book.imageLinks?.smallThumbnail),
    }
}

/** First sentence or two of the blurb, for the card. */
export function briefOf(about: string | undefined): string | undefined {
    if (!about) return undefined
    const flat = about.replace(/\s*\n+\s*/g, ' ')
    if (flat.length <= BRIEF_MAX) return flat
    const cut = flat.slice(0, BRIEF_MAX)
    const stop = cut.lastIndexOf('. ')
    if (stop > 30) return cut.slice(0, stop + 1)
    return cut.slice(0, cut.lastIndexOf(' ')) + '…'
}

export async function enrichBookItem(raw: string): Promise<BookMetadata | null> {
    if (!raw?.trim()) return null
    const { title, author } = splitTitleAuthor(raw.slice(0, 300))

    const [ol, gb] = await Promise.all([fromOpenLibrary(title, author), fromGoogleBooks(title, author)])
    const primary = ol || gb
    if (!primary) return null
    const other = primary === ol ? gb : ol

    const pick = <K extends keyof Found>(k: K): Found[K] | undefined => primary[k] ?? other?.[k]
    // Longer blurb wins: one is often a one-line tag, the other the real thing.
    const about = [ol?.about, gb?.about].filter(Boolean).sort((a, b) => b!.length - a!.length)[0]
    const bookAuthor = pick('author') || author
    const isbn = pick('isbn')
    const subjects = primary.subjects.length ? primary.subjects : other?.subjects || []

    const specs: Record<string, string | number> = {}
    if (pick('year')) specs.Year = pick('year') as string
    if (pick('pages')) specs.pages = pick('pages') as number
    if (pick('publisher')) specs.publisher = pick('publisher') as string

    const link = goodreadsLink(pick('title') || title, bookAuthor, isbn)
    return {
        image: pick('cover'),
        thumbnail: pick('thumb') || pick('cover'),
        subtitle: bookAuthor ? `by ${bookAuthor}` : 'Book',
        description: briefOf(about),
        about,
        author: bookAuthor,
        isbn,
        tags: subjects,
        link,
        links: [{ label: 'Goodreads', href: link }],
        specs,
        source: primary === ol ? 'open-library' : 'google-books',
        book_v: BOOK_ENRICH_VERSION,
        enrich_v: BOOK_ENRICH_VERSION,
    }
}
