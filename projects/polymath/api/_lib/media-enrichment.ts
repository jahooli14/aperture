/**
 * Films, TV, music, places and games on a Taste shelf: what it is, what it's
 * about, the facts that matter (year, runtime, who made it), and a link to
 * where people actually go for it — Letterboxd, IMDb, Spotify, a map.
 *
 * Wikipedia finds the page (wiki-lookup.ts, checked for kind and title);
 * Wikidata gives the facts and the outside IDs.
 */

import { findPage, fullText, wikidata, leftoverWords, normalTitle, type ItemKind, type WikiPage } from './wiki-lookup.js'

export const ENRICH_VERSION = 2

export interface ItemLink { label: string; href: string }

export interface MediaMetadata {
    image?: string
    thumbnail?: string
    subtitle: string
    description?: string
    about?: string
    tags: string[]
    link: string
    links: ItemLink[]
    specs: Record<string, string>
    director?: string
    creator?: string
    artist?: string
    developer?: string
    country?: string
    media?: 'film' | 'tv'
    source: 'wikipedia'
    enrich_v: number
}

/** List type → which kind of page to look for. */
export function kindFor(listType: string): ItemKind {
    if (['film', 'movie', 'tv', 'show'].includes(listType)) return 'film'
    if (listType === 'music') return 'music'
    if (listType === 'place') return 'place'
    if (listType === 'game') return 'game'
    return 'generic'
}

// ---------- text ----------

/** Drop pronunciations and foreign-name brackets from a Wikipedia lead. */
export function tidyLead(text: string): string {
    return text
        .replace(/\s*\((?:[^()]*?(?:pronounc|listen|IPA|lit\.|[A-Za-z]+:|;|\/)[^()]*?)\)/g, '')
        .replace(/\s*\[\d+\]/g, '')
        .replace(/\s+([,.;])/g, '$1')
        .replace(/[ \t]+/g, ' ')
        .trim()
}

/** Cut at a sentence end, never mid-word. */
export function cutAtSentence(text: string, max: number): string {
    const t = text.trim()
    if (t.length <= max) return t
    const cut = t.slice(0, max)
    const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'), cut.lastIndexOf('? '), cut.lastIndexOf('! '))
    if (stop > max * 0.4) return cut.slice(0, stop + 1).trim()
    return cut.slice(0, cut.lastIndexOf(' ')).trim() + '…'
}

/**
 * The set-up from a Premise / Synopsis / Plot section: first paragraph only,
 * so a plot section never gives the ending away.
 */
export function premiseFrom(fullExtract: string, max = 420): string | undefined {
    // Premise and Synopsis are written as a set-up; a Plot section starts mid-scene.
    const m = fullExtract.match(/\n==\s*(Premise|Synopsis)\s*==\s*\n+([\s\S]*?)(?=\n==|$)/i)
    if (!m) return undefined
    const first = m[2].split(/\n+/).map(s => s.trim()).find(s => s.length > 40 && !s.startsWith('=='))
    return first ? cutAtSentence(tidyLead(first), max) : undefined
}

export function briefFrom(text: string | undefined, max = 160): string | undefined {
    if (!text) return undefined
    return cutAtSentence(text.replace(/\s*\n+\s*/g, ' '), max)
}

// ---------- wikidata ----------

type Claims = Record<string, any[]>

function values(claims: Claims, prop: string): any[] {
    return (claims[prop] || []).map(c => c?.mainsnak?.datavalue?.value).filter(v => v !== undefined)
}

export function firstString(claims: Claims, prop: string): string | undefined {
    const v = values(claims, prop)[0]
    return typeof v === 'string' ? v : undefined
}

export function yearOf(claims: Claims, ...props: string[]): string | undefined {
    for (const p of props) {
        const years = values(claims, p).map(v => v?.time?.match(/^[+-](\d{4})/)?.[1]).filter(Boolean).sort()
        if (years.length) return years[0]
    }
    return undefined
}

export function runtimeOf(claims: Claims): string | undefined {
    const v = values(claims, 'P2047')[0]
    if (!v?.amount) return undefined
    let mins = Math.abs(parseFloat(v.amount))
    if (String(v.unit).endsWith('/Q11574')) mins = mins / 60 // seconds
    if (String(v.unit).endsWith('/Q25235')) mins = mins * 60 // hours
    if (!mins || mins > 1000) return undefined
    return `${Math.round(mins)} min`
}

export function labelsOf(claims: Claims, prop: string, labels: Record<string, string>, n = 2): string[] {
    return values(claims, prop).map(v => labels[v?.id]).filter(Boolean).slice(0, n)
}

function isTv(page: WikiPage, claims: Claims): boolean {
    const instance = values(claims, 'P31').map(v => v?.id)
    if (instance.some(id => ['Q5398426', 'Q1259759', 'Q63952888', 'Q15416', 'Q21191270'].includes(id))) return true
    return /\b(series|show|sitcom|miniseries|programme|program)\b/i.test(page.description)
}

/** "Comedy television series" → "Comedy"; "Drama film" → "Drama". */
export function genreTags(names: string[]): string[] {
    const out: string[] = []
    for (const n of names) {
        const t = cap(n.replace(/\s+(film|films|television series|tv series|television program(me)?|music|video game|game|genre)$/i, '').trim())
        if (t && t.length <= 24 && !out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t)
    }
    return out.slice(0, 3)
}

/** When nothing was found, still give somewhere useful to go. */
export function searchLinks(typed: string, listType: string): ItemLink[] {
    const q = encodeURIComponent(typed.trim())
    switch (kindFor(listType)) {
        case 'film': return [{ label: 'Letterboxd', href: `https://letterboxd.com/search/${q}/` }, { label: 'IMDb', href: `https://www.imdb.com/find/?q=${q}` }]
        case 'music': return [{ label: 'Spotify', href: `https://open.spotify.com/search/${q}` }]
        case 'place': return [{ label: 'Map', href: `https://www.google.com/maps/search/?api=1&query=${q}` }]
        default: return []
    }
}

function cap(s: string): string {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

// ---------- links ----------

export function filmLinks(title: string, claims: Claims, tv: boolean, wikiUrl: string): ItemLink[] {
    const letterboxd = firstString(claims, 'P6127')
    const imdb = firstString(claims, 'P345')
    const out: ItemLink[] = []
    if (!tv) out.push({ label: 'Letterboxd', href: letterboxd ? `https://letterboxd.com/film/${letterboxd}/` : `https://letterboxd.com/search/films/${encodeURIComponent(title)}/` })
    if (imdb) out.push({ label: 'IMDb', href: `https://www.imdb.com/title/${imdb}/` })
    out.push({ label: 'Wikipedia', href: wikiUrl })
    return out
}

export function musicLinks(query: string, claims: Claims, wikiUrl: string): ItemLink[] {
    const track = firstString(claims, 'P2207')
    const album = firstString(claims, 'P2205')
    const artist = firstString(claims, 'P1902')
    const spotify = track ? `https://open.spotify.com/track/${track}`
        : album ? `https://open.spotify.com/album/${album}`
        : artist ? `https://open.spotify.com/artist/${artist}`
        : `https://open.spotify.com/search/${encodeURIComponent(query)}`
    return [{ label: 'Spotify', href: spotify }, { label: 'Wikipedia', href: wikiUrl }]
}

export function placeLinks(name: string, country: string | undefined, wikiUrl: string): ItemLink[] {
    const q = [name, country].filter(Boolean).join(', ')
    return [{ label: 'Map', href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` }, { label: 'Wikipedia', href: wikiUrl }]
}

export function gameLinks(claims: Claims, wikiUrl: string): ItemLink[] {
    const steam = firstString(claims, 'P1733')
    const out: ItemLink[] = []
    if (steam) out.push({ label: 'Steam', href: `https://store.steampowered.com/app/${steam}/` })
    out.push({ label: 'Wikipedia', href: wikiUrl })
    return out
}

// ---------- the lookup ----------

export async function enrichMedia(typed: string, listType: string): Promise<MediaMetadata | null> {
    const kind = kindFor(listType)
    const page = await findPage(typed, kind)
    if (!page) return null

    const labelProps = ['P57', 'P170', 'P175', 'P136', 'P17', 'P178', 'P86']
    const [{ claims, labels }, text] = await Promise.all([
        wikidata(page.wikidataId, labelProps),
        kind === 'film' ? fullText(page.title) : Promise.resolve(''),
    ])

    const lead = cutAtSentence(tidyLead(page.extract), kind === 'film' ? 420 : 560)
    const premise = kind === 'film' ? premiseFrom(text) : undefined
    const about = [premise, lead].filter(Boolean).join('\n\n') || undefined
    const genres = genreTags(labelsOf(claims, 'P136', labels, 4))
    const specs: Record<string, string> = {}
    const meta: MediaMetadata = {
        image: page.image,
        thumbnail: page.thumbnail,
        subtitle: cap(page.description) || page.title,
        description: briefFrom(premise || lead),
        about,
        tags: genres,
        link: page.url,
        links: [],
        specs,
        source: 'wikipedia',
        enrich_v: ENRICH_VERSION,
    }

    if (kind === 'film') {
        const tv = isTv(page, claims)
        meta.media = tv ? 'tv' : 'film'
        const year = yearOf(claims, 'P577', 'P580')
        const ended = tv ? yearOf(claims, 'P582') : undefined
        if (year) specs.Year = tv ? (ended && ended !== year ? `${year}–${ended}` : `${year}–`) : year
        const runtime = tv ? undefined : runtimeOf(claims)
        if (runtime) specs.Runtime = runtime
        const director = labelsOf(claims, 'P57', labels)[0]
        const creator = labelsOf(claims, 'P170', labels)[0]
        if (!tv && director) meta.director = director
        if (tv && (creator || director)) meta.creator = creator || director
        meta.links = filmLinks(page.title.replace(/\s*\([^)]*\)$/, ''), claims, tv, page.url)
    } else if (kind === 'music') {
        const performer = labelsOf(claims, 'P175', labels)[0]
        // "Fields of gold Eva cassidy": the page is Sting's song, but they mean
        // Eva Cassidy's. Name who they named, and search for what they typed.
        const named = leftoverWords(typed, page.title).join(' ')
        const theirArtist = named && !(performer && normalTitle(performer).includes(named)) ? named : ''
        const artist = theirArtist ? theirArtist.split(' ').map(cap).join(' ') : performer
        if (artist) meta.artist = artist
        const year = theirArtist ? undefined : yearOf(claims, 'P577') // a release, never when a band formed
        if (year) specs.Year = year
        meta.links = theirArtist
            ? [{ label: 'Spotify', href: `https://open.spotify.com/search/${encodeURIComponent(typed.trim())}` }, { label: 'Wikipedia', href: page.url }]
            : musicLinks([page.title.replace(/\s*\([^)]*\)$/, ''), artist].filter(Boolean).join(' '), claims, page.url)
    } else if (kind === 'place') {
        const country = labelsOf(claims, 'P17', labels, 1)[0]
        if (country && country !== page.title) { meta.country = country; specs.Country = country }
        meta.links = placeLinks(page.title, country, page.url)
    } else if (kind === 'game') {
        const developer = labelsOf(claims, 'P178', labels)[0]
        if (developer) { meta.developer = developer; specs.Developer = developer }
        const year = yearOf(claims, 'P577')
        if (year) specs.Year = year
        meta.links = gameLinks(claims, page.url)
    } else {
        meta.links = [{ label: 'Wikipedia', href: page.url }]
    }

    meta.link = meta.links[0]?.href || page.url
    return meta
}
