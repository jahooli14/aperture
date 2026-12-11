/**
 * Where a Taste item links out to: Goodreads for books, Letterboxd / IMDb for
 * films and TV, Spotify for music, a map for places. Items saved before
 * enrichment stored `links` get a search link worked out here instead.
 */

export interface ItemLink { label: string; href: string }

type Meta = Record<string, unknown> | undefined

/** Bump with ENRICH_VERSION in api/_lib/media-enrichment.ts and book-enrichment.ts. */
export const ENRICH_VERSION = 2

/** List types the server looks up properly (quotes are the person's own words). */
export function isLookedUp(listType: string): boolean {
    return listType !== 'quote'
}

/** Saved by an older lookup and worth looking up again. */
export function needsReEnrich(meta: Meta, listType: string): boolean {
    if (!isLookedUp(listType)) return false
    const v = (meta?.enrich_v ?? meta?.book_v) as number | undefined
    return v !== ENRICH_VERSION
}

function isLinkList(x: unknown): x is ItemLink[] {
    return Array.isArray(x) && x.every(l => l && typeof l.label === 'string' && typeof l.href === 'string' && /^https:\/\//.test(l.href))
}

export function itemLinks(content: string, meta: Meta, listType: string): ItemLink[] {
    if (isLinkList(meta?.links) && meta.links.length) return meta.links
    const link = typeof meta?.link === 'string' && /^https:\/\//.test(meta.link) ? meta.link : undefined
    const q = (extra?: unknown) => encodeURIComponent([content, typeof extra === 'string' ? extra : ''].filter(Boolean).join(' '))

    switch (listType) {
        case 'book':
            if (link?.includes('goodreads.com')) return [{ label: 'Goodreads', href: link }]
            return [{ label: 'Goodreads', href: `https://www.goodreads.com/search?q=${q(meta?.author)}` }]
        case 'film': case 'movie': case 'tv': case 'show':
            return [
                { label: 'Letterboxd', href: `https://letterboxd.com/search/${q()}/` },
                ...(link ? [{ label: link.includes('imdb.com') ? 'IMDb' : 'Wikipedia', href: link }] : []),
            ]
        case 'music':
            return [{ label: 'Spotify', href: `https://open.spotify.com/search/${q()}` }, ...(link ? [{ label: 'Wikipedia', href: link }] : [])]
        case 'place':
            return [{ label: 'Map', href: `https://www.google.com/maps/search/?api=1&query=${q()}` }, ...(link ? [{ label: 'Wikipedia', href: link }] : [])]
        default:
            return link ? [{ label: link.includes('wikipedia.org') ? 'Wikipedia' : 'Details', href: link }] : []
    }
}
