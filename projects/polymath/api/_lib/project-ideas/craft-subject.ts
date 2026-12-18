/**
 * "Suggest a project": one thing to make in a craft they already make,
 * about something they said that has nothing to do with it.
 *
 * Why (17 Dec 2026, measured on the owner's real history). The nightly Read
 * pass had suggested "a vocal take over track two" about 25 times in 40 days,
 * built on the app's own words: projects the app had suggested before kept
 * their app-written pitch as a description, and the next run quoted it back
 * as evidence. The crossover slots paired a project with a note filed under
 * a project ("the bit referencing the dog… holds throughout the book"), so
 * they came back as admin ("Book dog reference check"). And the "where two
 * lines meet" press made contraptions: "a wooden box that plays a synth loop
 * when you tilt water in a glass tube", "a web app that counts stencil
 * sprays". What the owner kept: a photo log of petrol stations, one painted
 * wood block, five paradoxes on paper. One medium, one subject, small.
 *
 * So code picks the two halves:
 *   - the CRAFT is a project they really make things in (pieces on the
 *     shelf, or being made now). Never software, never an idea the app
 *     suggested, never the app itself.
 *   - the SUBJECT is something they said or loved that isn't filed under any
 *     project: a note, a rated list item, an article voted good. Not one an
 *     idea used in the last 30, not sensitive, not an answer to the app.
 * The model only writes it up, picking the one pair of three that makes an
 * honest piece. The quote and the evidence are checked in code.
 */

import type { GatherResult, IdeaEvidence, ProjectIdea } from './types.js'

export interface CraftProject {
  id: string
  title: string
  description: string | null
  status: string
  stage: string | null
  appSuggested: boolean
  pieces: number
  /** What one piece is called ("painting", "mix"), when they've said. */
  unit?: string | null
}

export interface Craft { project_id: string; title: string; description: string; pieces: number; makingNow: boolean; unit?: string | null }
export interface Subject { kind: 'memory' | 'list_item' | 'reading'; id: string; label: string; date: string; text: string }
export interface CraftPair { craft: Craft; subject: Subject }

/** The app, or software: a "project" in it comes back as a tracker app. */
const NOT_A_CRAFT = /^(aperture|theseus|polymath)$|\b(apps?|website|web ?site|software|knowledge base|database|platform|plugin)\b/i

/** Pure: the projects they actually make things in, most made first. */
export function craftsFrom(projects: CraftProject[]): Craft[] {
  return projects
    .filter(p => !p.appSuggested && p.status !== 'abandoned' && p.status !== 'archived')
    .filter(p => !NOT_A_CRAFT.test(p.title.trim()) && !NOT_A_CRAFT.test(p.description ?? ''))
    .map(p => ({
      project_id: p.id,
      title: p.title.trim(),
      description: (p.description ?? '').trim().slice(0, 220),
      pieces: p.pieces,
      unit: p.unit ?? null,
      makingNow: p.stage === 'active' && p.status === 'active',
    }))
    // Pieces on the shelf prove the craft; a Making now project with none
    // (the novel) is still real work. A build-list project with nothing made
    // is only a plan.
    .filter(c => c.pieces > 0 || c.makingNow)
    .sort((a, b) => b.pieces - a.pieces || Number(b.makingNow) - Number(a.makingNow))
}

const MIN_SUBJECT_WORDS = 8
const SUBJECT_MAX_DAYS = 365
const APP_TALK = /\b(app development|app|spark response)\b/i

/** Pure: things they said or loved that belong to no project yet. */
export function subjectsFrom(g: GatherResult, now: number = Date.now()): Subject[] {
  const used = new Set(g.used_source_ids ?? [])
  const fresh = (d: string) => { const age = (now - Date.parse(d)) / 86_400_000; return age >= 0 && age <= SUBJECT_MAX_DAYS }
  const out: Subject[] = []
  for (const m of g.memories) {
    if (m.filed || used.has(m.id) || !fresh(m.created_at)) continue
    if (m.body.split(/\s+/).filter(Boolean).length < MIN_SUBJECT_WORDS) continue
    if (m.themes.some(t => APP_TALK.test(t)) || APP_TALK.test(m.title ?? '')) continue
    out.push({ kind: 'memory', id: m.id, label: m.title || 'voice note', date: m.created_at, text: m.body })
  }
  for (const li of g.list_items) {
    if (used.has(li.id)) continue
    const loved = (li.user_rating ?? 0) >= 4 || li.reaction === 'sparked' || li.reaction === 'make'
    if (!loved) continue
    out.push({ kind: 'list_item', id: li.id, label: `${li.list_type}: ${li.content}`, date: li.created_at, text: [li.content, li.note].filter(Boolean).join(' — ') })
  }
  for (const r of g.reading) {
    if (used.has(r.id) || r.resonance !== 'good' || !r.title) continue
    out.push({ kind: 'reading', id: r.id, label: r.title, date: r.created_at, text: [r.title, r.excerpt].filter(Boolean).join(' — ') })
  }
  return out
}

/** Pure: one craft, and up to `count` different subjects to make in it.
 *  The craft is picked here, not by the model: offered three crafts, it
 *  chose painting four presses in four. A craft one of the last ideas used
 *  sits out while another is there; more pieces made, a little likelier.
 *  Random, so each press goes somewhere new. */
export function pickCraftPairs(
  crafts: Craft[], subjects: Subject[], count = 3, rand: () => number = Math.random, avoid: ReadonlySet<string> = new Set(),
): CraftPair[] {
  if (!crafts.length || !subjects.length) return []
  const rested = crafts.filter(c => !avoid.has(c.project_id))
  const pool = rested.length ? rested : crafts
  const w = pool.map(c => 1 + Math.log2(1 + c.pieces) + (c.makingNow ? 1 : 0))
  let r = rand() * w.reduce((a, b) => a + b, 0)
  let i = 0
  while (i < pool.length - 1 && r >= w[i]) { r -= w[i]; i++ }
  const craft = pool[i]
  const subjectPool = [...subjects]
  const pairs: CraftPair[] = []
  while (pairs.length < count && subjectPool.length) {
    const subject = subjectPool.splice(Math.floor(rand() * subjectPool.length), 1)[0]
    pairs.push({ craft, subject })
  }
  return pairs
}

/** Contraptions, software and cliché formats: what the owner turned down. */
const ANTI_PATTERNS: [RegExp, string][] = [
  [/\b(app|web ?app|website|tracker|dashboard|database|script|bot|plugin|qr code)\b/i, 'software'],
  [/\b(newsletter|podcast|zine|course|digital garden|second brain|directory of)\b/i, 'cliché format'],
  [/\b(sensor|arduino|led strip|motor|circuit|that plays|that lights|that hums|that responds|when you tilt)\b/i, 'contraption'],
  [/\b(research|look up|look online|search (for|online)|google( maps)?|open (your|a) map|camera roll|new album|sort (through|your)|pull the (shots|photos)|make a list|create a (file|folder|document)|open settings|plan out)\b/i, 'admin'],
  [/\b(the (exact )?(shape|structure|order|sequence|rhythm|pattern|logic|essence) of|formation|full circle|matching the number|based on the (lines|structure|shape)|in (that|the same|the) (exact )?(order|sequence)|translat\w+|represent\w*|evok\w+)\b/i, 'abstract'],
  [/\b(paired with|plus (a|an|one) [\w-]+ (cover|sleeve|painting)|(cover|sleeve) (painting|art)|painted sleeve|its sleeve|with a (cover|sleeve))\b/i, 'two jobs'],
  [/\b(rewrite|redraft|revise|re-?edit|proofread)\b|\b(manuscript|chapter (one|two|three|four|five|\d+)|next mix|mix (nine|ten|\d+))\b/i, 'work on what they already have'],
]

const ADMIN = ANTI_PATTERNS.find(([, why]) => why === 'admin')![0]

/** Pure: the first anti-pattern an idea hits, or null. */
export function antiPattern(text: string): string | null {
  for (const [re, why] of ANTI_PATTERNS) if (re.test(text)) return why
  return null
}

function quoteSlice(text: string): string {
  const first = text.split(/(?<=[.!?])\s+/)[0] ?? text
  const words = first.split(/\s+/).filter(Boolean)
  return words.length > 18 ? `${words.slice(0, 18).join(' ')}…` : first
}

function sayDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' })
}

/** The prompt. Pairs go last so the stable part can be cached. */
export function buildCraftIdeaPrompt(pairs: CraftPair[], g: GatherResult, plainRules: string, brief: string | null): string {
  const rejected = g.prior_ideas.rejected.slice(0, 12).map(r => `  • "${r.title}"${r.feedback ? ` (${r.feedback})` : ''}`).join('\n') || '  (none)'
  const kept = g.prior_ideas.built.slice(0, 8).map(b => `  • "${b.title}"`).join('\n') || '  (none)'
  const recent = g.recent_titles.slice(0, 12).map(t => `  • "${t.title}"`).join('\n') || '  (none)'
  const craft = pairs[0].craft
  const subjects = pairs.map((p, i) => `  ${i}. (${p.subject.kind === 'memory' ? `they said, ${sayDate(p.subject.date)}` : p.subject.kind === 'list_item' ? 'on their lists, loved' : 'an article they voted good'}) "${p.subject.text.slice(0, 600)}"`).join('\n')
  const pairBlock = `THE CRAFT: "${craft.title}"${craft.description ? ` — ${craft.description}` : ''} (${madeLine(craft)})

THE SUBJECTS (code picked these; choose the ONE with a real thing in it worth making a piece of. If none has one, answer {"pair": null} and nothing else: another set comes next):
${subjects}`
  return `A friend who knows this person is suggesting ONE new thing for them to make.

The rule: it is made in the CRAFT they already make things in, and it is OF a SUBJECT from somewhere else in their life. One medium, one subject. Small enough to finish in a sitting or a weekend with what they already have.
- The piece shows the real thing the subject names: the person, place, object, moment, sound or story itself, plainly. A painting of it, photos of it, a mix of songs about it or from it, pages set in it.
- Never turn the subject into a pattern. No "the shape of", "the structure of", "the order of", "formation", "full circle", "one canvas per item", no counting its words or things. Borrowing a structure is the forced kind of clever. They should get it at a glance and think "oh, nice", with nothing to explain.
- A thought, a goal, an errand or an opinion with no thing in it to show ("having a few clear targets helps", "sort the cable drawer", "they're well organised this year") is not a subject. Skip it.
- Then give it ONE twist that makes it worth making: an odd viewpoint, a strange scale, a long or tiny span of time, a hard limit, the overlooked part, or the version nobody would think to make. Still the real thing, still showable. Not "a painting of the orange" but "the same orange painted every day for a week as it goes soft". The test: they grin and want to start tonight. The twist is in the idea; the words stay plain.
- And it should push them: ask for something they haven't done yet in this craft. A technique they haven't tried, a harder limit, a much bigger or smaller size, making it out in public, finishing in one go, a first. A stretch, not a chore: still doable this weekend with what they have.
- One piece, one job. No cover, sleeve or painting alongside a mix, no second thing paired with it.
- A limit must make the piece better, not be an exercise for its own sake. Bad: "describe it without naming a single thought", "everything at exactly 115 BPM".
- Same medium as the craft: a novel means they write; photos mean they photograph; paintings mean they paint; DJ mixes mean they mix. Never switch medium.
- A separate one-off, not the next piece of that project ("mix nine", "chapter three") and not work on it.
- A trip or moment that is over (a weekend away, a day out) is made from memory or their photos, never "while you are there" or "go back to".
- Use only what the subject says. Don't invent a colour, object, page number or place it doesn't mention.

GOOD (foreign examples, for the shape only):
- A potter who said "the harbour wall at low tide is the best green I've ever seen" -> "Tide line cups": seven cups, each glazed the green of the wall at a different hour as the tide drops.
- Someone who photographs shopfronts and said "the old man who feeds the pigeons outside the station every morning" -> "Pigeon height": one morning of the pigeon man, every photo taken from the pavement, at pigeon height.
- A DJ who loved a film set in 1970s Lagos -> "Taxi radio, Lagos '75": a 30-minute mix of Afrobeat from those years, as if heard from the back of a cab crossing the city.
- A writer who said "my gran kept every bus ticket in a biscuit tin" -> "The tin": one page per ticket, each the journey it was bought for.
BAD:
- "Paint the shape of the time your baby sleeps on you" (a feeling turned into shapes: abstract)
- "Three canvases, because you said three targets" (borrows a number: forced)
- "Lay the photos out in the order of your walk" (borrows a sequence: forced)
- "A wooden box that plays a loop when you tilt water in a tube" (a contraption: two media glued together)
- "A web app that counts your stencil sprays" (software)
- "Open chapter one and check every mention of the dog" (admin on work they already have)

${pairBlock}

THEY SAID NO TO THESE (stay out of the category):
${rejected}

THEY KEPT THESE (this is the size and plainness they like):
${kept}

ALREADY SHOWN LATELY (don't repeat, even reworded):
${recent}
${brief && brief.trim() ? `\nTHEIR BRIEF (follow it where it doesn't break the rule above):\n${brief.trim()}\n` : ''}
${plainRules}
Anti-example of voice: "This bridges your reflective walking practice with your visual output." Say instead: "Paint the snow you saw in Austria, three small canvases."

JSON only:
{
  "angles": ["three different twists you could take, ≤10 words each"],
  "pair": "the number of the SUBJECT you chose, e.g. 0",
  "title": "≤6 words, names the thing (use the most surprising angle that still passes every rule)",
  "pitch": "2-3 short sentences. What it is, naming the thing from the subject and the twist. What's new for them in it. What done looks like.",
  "quote": "4-15 words copied exactly from the SUBJECT",
  "next_step": "ONE physical action with what they already have, done in under ten minutes, nothing to buy or set up first. A real start on the piece, not prep."
}`
}

/** Pure: "27 paintings made", "8 mixes made", "being made now". */
export function madeLine(c: Pick<Craft, 'pieces' | 'unit'>): string {
  if (!c.pieces) return 'being made now'
  const unit = c.unit?.trim() || 'piece'
  const plural = /(s|x|z|ch|sh)$/i.test(unit) ? `${unit}es` : `${unit}s`
  return `${c.pieces} ${c.pieces === 1 ? unit : plural} made`
}

function shortLabel(text: string, n = 220): string {
  return text.length > n ? `${text.slice(0, n - 1)}…` : text
}

/** Pure: read the model's answer against the pairs it was given. */
export function parseCraftIdea(raw: string, pairs: CraftPair[]): { idea: ProjectIdea | null; why?: string } {
  let item: { pair?: unknown; title?: unknown; pitch?: unknown; quote?: unknown; next_step?: unknown }
  try { item = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')) } catch { return { idea: null, why: 'unparseable' } }
  if (item.pair === null) return { idea: null, why: 'none of these subjects fit' }
  const idx = Number(item.pair)
  const pair = Number.isInteger(idx) ? pairs[idx] : undefined
  if (!pair) return { idea: null, why: 'no such pair' }
  const title = typeof item.title === 'string' ? item.title.trim().slice(0, 80) : ''
  const pitch = typeof item.pitch === 'string' ? item.pitch.trim().slice(0, 600) : ''
  const next = typeof item.next_step === 'string' ? item.next_step.trim().slice(0, 300) : ''
  if (title.length < 3 || !pitch || !next) return { idea: null, why: 'missing fields' }
  const bad = antiPattern(`${title}. ${pitch}`) ?? (ADMIN.test(next) ? 'admin' : null)
  if (bad) return { idea: null, why: `${bad}: "${title}"` }
  if (pair.craft.title.toLowerCase() === title.toLowerCase()) return { idea: null, why: 'restates the craft project' }

  const claimed = typeof item.quote === 'string' ? item.quote.trim().replace(/^["“]|["”]$/g, '') : ''
  const quote = claimed.length >= 8 && pair.subject.text.toLowerCase().includes(claimed.toLowerCase()) ? claimed : quoteSlice(pair.subject.text)
  const { craft, subject } = pair
  const said = subject.kind === 'memory'
    ? `On ${sayDate(subject.date)} you said: “${quote}”`
    : subject.kind === 'list_item' ? `You loved ${subject.label.replace(/^[^:]+: /, '')}.` : `You voted good: “${subject.label}”.`
  const evidence: IdeaEvidence[] = [
    { kind: 'project', source_id: craft.project_id, label: craft.title, date: '', excerpt: madeLine(craft) },
    { kind: subject.kind, source_id: subject.id, label: subject.label, date: subject.date.slice(0, 10), excerpt: shortLabel(subject.text) },
  ]
  return {
    idea: {
      rank: 1,
      title,
      pitch,
      why_now: `A one-off in the same craft as ${craft.title}. ${said}`,
      next_step: next,
      evidence,
      seed_pair: {
        centre_kind: 'project_active', centre_id: craft.project_id,
        arrival_kind: subject.kind === 'list_item' ? 'list_item' : subject.kind, arrival_id: subject.id,
      },
    },
  }
}
