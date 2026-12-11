/**
 * Find the right Wikipedia page for a list item, of the right kind.
 *
 * The old lookup took the first search hit, so "After life" on a film list
 * became the afterlife and "Northern soul: still burning" a Verve album.
 * Now: search the title (and the title plus a kind word), read every
 * candidate's short description, and keep only one that is the right kind
 * of thing and whose title matches what was typed.
 */

export type ItemKind = 'film' | 'music' | 'place' | 'game' | 'generic'

export interface WikiPage {
    title: string
    description: string
    extract: string
    image?: string
    thumbnail?: string
    wikidataId?: string
    url: string
}

const UA = 'Theseus-lists/1.0 (personal list app)'
const TIMEOUT_MS = 8000

/** What the page's short description must say for each kind. */
export const KIND_MATCH: Record<ItemKind, RegExp | null> = {
    film: /\b(film|movie|documentary|television|tv|series|miniseries|sitcom|show|anime|animated|drama|comedy)\b/i,
    music: /\b(song|single|album|ep|band|musician|singer|rapper|dj|group|duo|composer|tenor|soprano|baritone|producer|record|soundtrack|theme|music|songwriter|orchestra|mixtape|instrumental)\b/i,
    place: /\b(city|town|village|capital|country|island|region|park|mountain|lake|river|museum|gallery|restaurant|bar|pub|caf[eé]|hotel|building|street|square|neighbou?rhood|district|borough|beach|state|province|municipality|bridge|cathedral|church|castle|palace|garden|valley|coast|market|venue|landmark|area|suburb|county|national park)\b/i,
    game: /\b(game|video game|board game|card game|puzzle)\b/i,
    generic: null,
}

/** Words added to the second search, to pull the right kind up. */
const KIND_HINT: Record<ItemKind, string> = {
    film: 'film OR television series',
    music: 'song OR album OR band OR musician',
    place: '',
    game: 'game',
    generic: '',
}

export function normalTitle(s: string): string {
    return s.toLowerCase()
        .replace(/\([^)]*\)/g, ' ')
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\b(the|a|an)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

function words(s: string): string[] {
    return normalTitle(s).split(' ').filter(w => w.length > 1)
}

/**
 * Score a candidate against what was typed. 0 means "not this".
 * The typed text may carry extra words ("Gold - Spandau ballet"), so a page
 * whose title is inside it counts, as long as the rest shows up in the
 * page's description or parenthetical ("Gold (Spandau Ballet song)").
 */
export function scoreCandidate(typed: string, page: Pick<WikiPage, 'title' | 'description' | 'extract'>, kind: ItemKind): number {
    const want = KIND_MATCH[kind]
    if (want && !want.test(page.description || '') && !want.test((page.extract || '').slice(0, 200))) return 0
    if (/disambiguation|topics referred to by the same term/i.test(page.description)) return 0
    if (kind === 'film' && /\bepisodes?\b/i.test(page.description)) return 0

    const t = normalTitle(typed)
    const p = normalTitle(page.title)
    if (!t || !p) return 0
    const typedWords = words(typed)
    const near = new Set(words(`${page.title} ${page.description}`))
    const anywhere = new Set(words(`${page.title} ${page.description} ${page.extract}`))
    const covered = typedWords.filter(w => near.has(w)).length / Math.max(1, typedWords.length)

    let title = 0
    if (p === t) title = 10
    else if (t.startsWith(p + ' ') || t.endsWith(' ' + p) || t.includes(' ' + p + ' ')) title = 5
    else if (p.startsWith(t + ' ') || p.endsWith(' ' + t)) title = 4
    // No title match: every word typed must be in the title or description.
    if (title === 0) return covered === 1 ? 3 : 0
    // Words typed beyond the title ("Eva Cassidy") must be explained by the page.
    // "How to change your mind" is not "Change Your Mind": small words left over mean a different title.
    if (title === 5) {
        const left = leftoverWords(typed, page.title)
        if (left.some(w => SMALL_WORDS.has(w)) || !left.every(w => anywhere.has(w))) return 0
    }
    return title + covered * 3
}

const SMALL_WORDS = new Set(['how', 'to', 'of', 'in', 'on', 'for', 'with', 'and', 'my', 'your', 'i', 'you', 'do', 'is', 'it', 'at', 'by', 'from', 'we', 'me', 'what', 'why', 'when', 'where', 'who', 'not', 'no', 'all', 'be', 'up', 'out', 'our', 'his', 'her', 'their'])

/** Words typed that aren't in the page title: usually an artist or author. */
export function leftoverWords(typed: string, pageTitle: string): string[] {
    const inTitle = new Set(words(pageTitle))
    return words(typed).filter(w => !inTitle.has(w))
}

async function getJson(url: string): Promise<any | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
        try {
            const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' } })
            if (res.status === 429 && attempt === 0) { await new Promise(r => setTimeout(r, 800)); continue }
            if (!res.ok) return null
            return await res.json()
        } catch {
            return null
        } finally {
            clearTimeout(timer)
        }
    }
    return null
}

const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*'

async function search(q: string, limit = 5): Promise<string[]> {
    const data = await getJson(`${API}&action=query&list=search&srprop=&srlimit=${limit}&srsearch=${encodeURIComponent(q)}`)
    return (data?.query?.search || []).map((r: any) => r.title as string)
}

async function details(titles: string[]): Promise<WikiPage[]> {
    if (!titles.length) return []
    const url = `${API}&action=query&redirects=1&prop=extracts|pageimages|pageprops|description|info`
        + `&inprop=url&exintro=1&explaintext=1&piprop=original|thumbnail&pithumbsize=500&pilicense=any&ppprop=wikibase_item|disambiguation`
        + `&titles=${encodeURIComponent(titles.join('|'))}`
    const data = await getJson(url)
    const pages: any[] = data?.query?.pages || []
    const byTitle = new Map(pages.map(p => [p.title, p]))
    // Keep search order; follow redirects to their target title.
    const redirect = new Map<string, string>((data?.query?.redirects || []).map((r: any) => [r.from, r.to]))
    const out: WikiPage[] = []
    const seen = new Set<string>()
    for (const t of titles) {
        const p = byTitle.get(redirect.get(t) || t)
        if (!p || p.missing || p.pageprops?.disambiguation !== undefined || seen.has(p.title)) continue
        seen.add(p.title)
        out.push({
            title: p.title,
            description: p.description || '',
            extract: p.extract || '',
            image: p.original?.source,
            thumbnail: p.thumbnail?.source || p.original?.source,
            wikidataId: p.pageprops?.wikibase_item,
            url: p.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
        })
    }
    return out
}

/** The best page of the right kind, or null if none is good enough. */
export async function findPage(typed: string, kind: ItemKind): Promise<WikiPage | null> {
    const q = typed.trim().slice(0, 200)
    if (!q) return null
    const hint = KIND_HINT[kind]
    const [a, b] = await Promise.all([search(q), hint ? search(`${q} ${hint}`) : Promise.resolve([] as string[])])
    const titles = [...new Set([...a, ...b])].slice(0, 10)
    const pages = await details(titles)
    let best: WikiPage | null = null
    let bestScore = 0
    pages.forEach((page, i) => {
        const s = scoreCandidate(q, page, kind) - i * 0.05 // earlier search hits win ties
        if (s > bestScore) { best = page; bestScore = s }
    })
    return best
}

/** The page's full plain text, with "== Heading ==" lines kept. */
export async function fullText(title: string): Promise<string> {
    const data = await getJson(`${API}&action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&titles=${encodeURIComponent(title)}`)
    return data?.query?.pages?.[0]?.extract || ''
}

/** Wikidata claims for one item, plus English labels for the items they point at. */
export async function wikidata(id: string | undefined, labelProps: string[]): Promise<{ claims: Record<string, any[]>; labels: Record<string, string> }> {
    const empty = { claims: {}, labels: {} }
    if (!id) return empty
    const data = await getJson(`https://www.wikidata.org/wiki/Special:EntityData/${id}.json`)
    const claims: Record<string, any[]> = data?.entities?.[id]?.claims || {}
    const ids = labelProps.flatMap(p => (claims[p] || []).slice(0, 3).map(c => c?.mainsnak?.datavalue?.value?.id).filter(Boolean))
    if (!ids.length) return { claims, labels: {} }
    const lab = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels&languages=en&ids=${[...new Set(ids)].join('|')}`)
    const labels: Record<string, string> = {}
    for (const [qid, e] of Object.entries<any>(lab?.entities || {})) {
        const l = e?.labels?.en?.value
        if (l) labels[qid] = l
    }
    return { claims, labels }
}
