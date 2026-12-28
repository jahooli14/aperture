/**
 * The default episode: one insight from their own notes, set against two
 * real outside views that disagree. Pure + tested, apart from the one model
 * call that decides whether their things really connect.
 *
 * Why (20 Dec 2026, owner). The aim, in their words: "an insight which is
 * relevant to you, but with contrasting perspectives to avoid it becoming an
 * echo chamber". The last episode failed it four ways: the link was forced (a
 * review of someone else's book "connected" to the novel), only ~90 seconds of
 * true material was stretched to three minutes so the hosts invented filler
 * ("polishing the front door when the plumbing's not done"), the takeaway
 * invented where they were in the project ("chapter five", when chapter two is
 * next), and a whole note was read back with its "like" and "yeah" in.
 * So: a link must be checked as real before it's used, the outside cases are
 * two views that answer the question differently, the project is only ever
 * described from a state block, their notes are paraphrased, and the ending
 * is usually a question to take away, not a task.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { parseModelJson } from './schemas.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { HOSTS } from './walk-script.js'
import { nodeKey, pickThread, toItem, type GraphNode, type ThreadPick, type Usage } from './venn-graph.js'
import type { EpisodeSource, PastRecipe, ThreadItem } from './venn-recipe.js'
import type { MakingProject } from './venn-carry.js'
import { orderViews, runBlock, summaryHint, lensHint, type Shape, type Lead } from './venn-shape.js'

/** What a note sounds like spoken: "yeah", "like,", "you know". Pure. */
export function scrubSaid(text: string): string {
  return text
    .replace(/\b(um+|uh+|erm+|er)\b[,.]?\s*/gi, '')
    .replace(/\b(you know|i mean|i guess|sort of|kind of|basically|literally)\b,?\s*/gi, '')
    .replace(/(^|[.!?]\s+)(yeah|yes|so|okay|ok|right|well|and yeah|and)[,\s]+/gi, '$1')
    .replace(/,\s*like,\s*/gi, ', ')
    .replace(/\blike,\s+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())
    .trim()
}

export interface Connection {
  connects: boolean
  /** The one question their things raise, which any maker has met. */
  question: string | null
  /** What they plainly share, in their own nouns. */
  shared: string | null
}

const itemLine = (i: ThreadItem): string => {
  const when = i.month ? ` (${i.month})` : ''
  if (i.kind === 'memory') return `- A note${when}: "${scrubSaid(i.said)}"`
  if (i.kind === 'list_item') return `- On their lists${when}: ${i.title}. ${scrubSaid(i.said)}`
  if (i.kind === 'reading') return `- An article they saved and rated good${when}: ${i.title}. ${scrubSaid(i.said)}`
  if (i.parked) return `- An older/parked project of theirs${when} (contrast/memory only — NOT actively being worked on): ${i.title}. ${scrubSaid(i.said)}`
  return `- A project they are actively working on: ${i.title}. ${scrubSaid(i.said)}`
}

export function connectionPrompt(items: ThreadItem[]): string {
  return `Here are two or three things one person made, saved or said, from different times:
${items.map(itemLine).join('\n')}

Do these bear on the SAME question about making things (a craft problem, a choice, a way of working)?
- Say yes only when two or more of them are plainly about the same question. A passive review or bare reaction to someone else's book, film or news ("loved it", "great piece") is NOT enough — DO say yes, however, when a note describes a specific mechanism, constraint, or surprising craft detail they read or heard elsewhere, even if they didn't spell out how it connects to their own work yet. Say no when it is a stretch; saying no is a good answer. A question about software, an app, or a tool for taking notes does not count: it must be about making a creative thing (writing, music, painting, building, photographing).
- "question": one plain sentence about a CHOICE or TENSION in making, one where two good makers would answer differently. Never about the person, never their feelings or reasons, never a how-to with one right answer. Bad: "Why do you avoid finishing?" Bad: "What kind of table can you make from a tree stump?" Good: "How early should a thing that has to pay off at the end first appear?" Good: "Should a piece keep the marks of how it was made, or hide them?"
- "shared": one plain sentence on what they have in common, using only their own nouns. No reasons, no feelings.

${PLAIN_ENGLISH_RULES}

Reply with JSON only: {"connects": true or false, "question": "", "shared": ""}`
}

/** Reads the answer. Anything unreadable, or a yes with no question, is a no. Pure. */
export function parseConnection(text: string): Connection {
  const no: Connection = { connects: false, question: null, shared: null }
  let raw: Record<string, unknown>
  try {
    const p = parseModelJson(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim())
    if (!p || typeof p !== 'object') return no
    raw = p as Record<string, unknown>
  } catch {
    return no
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '')
  const question = str(raw.question)
  const shared = str(raw.shared)
  if (raw.connects !== true || question.length < 12 || question.length > 220) return no
  return { connects: true, question, shared: shared.slice(0, 260) || null }
}

export interface InsightDeps {
  ask: (prompt: string, timeoutMs: number) => Promise<string>
}

export const liveInsightDeps: InsightDeps = {
  ask: (prompt, timeoutMs) =>
    generateText(prompt, { model: MODELS.DEFAULT_CHAT, responseFormat: 'json', thinkingLevel: 'low', maxTokens: 700, timeoutMs }),
}

export async function checkConnection(items: ThreadItem[], deps: InsightDeps = liveInsightDeps, timeoutMs = 12_000): Promise<Connection> {
  try {
    return parseConnection(await deps.ask(connectionPrompt(items), timeoutMs))
  } catch {
    return { connects: false, question: null, shared: null }
  }
}

const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length

/**
 * Enough real words to build an episode on. A fragment or a bare list item
 * gives the hosts nothing to say, so they stretch it (a gate tester, 20 Dec
 * 2026: "the notes are three scraps and the episode is mostly about them"). Pure.
 */
export function hasSubstance(pick: ThreadPick): boolean {
  const notes = [pick.trigger, ...pick.links.map(l => l.node)].filter(n => n.kind === 'memory' || n.kind === 'reading')
  const words = notes.reduce((n, x) => n + wordCount(x.said), 0)
  return pick.trigger.kind === 'memory' || pick.trigger.kind === 'reading'
    ? wordCount(pick.trigger.said) >= 15 && words >= 30
    : words >= 30
}

/** How many starting notes are looked at, all at once, before giving up. */
export const CONNECTION_TRIES = 4
/** Single round: cuts pair-matching calls by 75% (falls back to unified planner if none match). */
export const CONNECTION_ROUNDS = 1

/**
 * The first trigger (in pick order) whose things really connect. Several are
 * checked at the same time: one cheap read each, so a no costs no extra wait.
 * A trigger that doesn't connect is set aside for this episode, not used up.
 * Null when nothing connects.
 */
export async function pickConnectedThread(
  nodes: GraphNode[],
  usage: Usage,
  past: PastRecipe[],
  trace: string[],
  deps: InsightDeps = liveInsightDeps,
  tries = CONNECTION_TRIES,
): Promise<{ pick: ThreadPick; connection: Connection } | null> {
  const turnedDown = new Set<string>()
  for (let round = 0; round < CONNECTION_ROUNDS; round++) {
    const picks: ThreadPick[] = []
    let exhausted = false
    while (picks.length < tries) {
      const pick = pickThread(nodes, usage, past, Date.now(), Math.random, turnedDown)
      if (!pick) { exhausted = true; break }
      turnedDown.add(nodeKey(pick.trigger))
      if (hasSubstance(pick)) picks.push(pick)
    }
    if (!picks.length) return null
    const checks = await Promise.all(
      picks.map(pick => checkConnection([toItem(pick.trigger), ...pick.links.map(l => toItem(l.node))], deps)),
    )
    picks.forEach((pick, i) => {
      trace.push(`connection ${checks[i].connects ? 'yes' : 'no'}: "${pick.trigger.title.slice(0, 40)}"${checks[i].question ? ` → ${checks[i].question!.slice(0, 80)}` : ''}`)
    })
    const first = checks.findIndex(c => c.connects)
    if (first >= 0) return { pick: picks[first], connection: checks[first] }
    if (exhausted) return null
  }
  return null
}

// ---------------------------------------------------------------------------
// What is true about the project now.

/** Their own last words and what the project is, as the hosts may describe it. Null with nothing to say. Pure. */
export function stateBlock(anchor: MakingProject | null): string | null {
  if (!anchor) return null
  const lines = [`- The project: ${anchor.title}`]
  if (anchor.description) lines.push(`- What it is: ${anchor.description.slice(0, 240)}`)
  if (anchor.lastSaid) lines.push(`- Their last words on it: "${scrubSaid(anchor.lastSaid)}"`)
  if (anchor.made) lines.push(`- Made so far: ${anchor.made}`)
  return lines.length > 1 ? lines.join('\n') : null
}

export type Ending = 'question' | 'step'

/** Question endings rotate, so they are not all a this-or-that. One punchy spoken clause, never a two-part homework prompt. Pure. */
export const QUESTION_STYLES = [
  'One short, haunting WHAT WOULD HAPPEN question (under 16 words, ONE clause — never two questions joined with "and what does that..."). Example: "If you pulled one whole layer out of the track right now, what would suddenly get loud?"',
  'One short, haunting WHICH PART question (under 16 words, ONE clause — never two questions joined with "and"). Example: "Which quiet room in the book is actually carrying the whole thing?"',
  'One short, haunting WHAT WOULD YOU LOSE question (under 16 words, ONE clause — never two questions joined with "and"). Example: "What dies in the chair the second you force that back rail straight?"',
  'One short, haunting WHY question (under 16 words, ONE clause — never two questions joined with "and"). Example: "Why does the moment a sound stops hit harder than anything you add?"',
]
export function questionStyle(n: number): string {
  return QUESTION_STYLES[n % QUESTION_STYLES.length]
}

/**
 * Mostly a question to take away (owner, 20 Dec 2026: "more often than a
 * next step"). A step only when the project has a state to build it from, and
 * only when none of the last three episodes ended on one. Pure.
 */
export function endingFor(pastCarries: (string | null)[], hasState: boolean): Ending {
  if (!hasState) return 'question'
  const lastThree = pastCarries.slice(0, 3)
  const stepped = lastThree.some(c => !!c && !/\?\s*$/.test(c))
  return stepped || lastThree.length < 3 ? 'question' : 'step'
}

// ---------------------------------------------------------------------------
// The prompt.

export interface InsightPlan {
  things: ThreadItem[]
  question: string
  shared: string | null
  outside: { claim: string; stance: string }[]
  state: string | null
  anchorTitle: string | null
  ending: Ending
  shape: Shape
  lead: Lead
  /** Titles and questions of past episodes, so this asks a new one. */
  past: { title: string; summary: string | null }[]
  /** If the listener talked back to a recent episode, pick up their thread. */
  talkBack?: { episodeTitle: string; carry: string | null; said: string; count?: number } | null
  /** Episode length ('quick' ~3-4m default, 'deep' ~7-8m). */
  length?: 'quick' | 'deep'
  /** Episode mode for subtle framing differences. */
  mode?: 'venn' | 'project' | 'weekly' | 'custom'
  /** Explicit subject requested by the listener in custom mode. */
  customPrompt?: string | null
  /** Formatted Living Dossier + recent pieces block for project deep-dives. */
  dossierBlock?: string | null
  /** Compact show memory of the last few episodes for natural callbacks. */
  showMemory?: { title: string; anchorTitle: string | null; carry: string | null; stances: string[] }[]
  /** What happened when they tried last episode's step on a project. */
  lastTry?: { carry: string; project: string; said: string } | null
  /** Verified Wikipedia source pages backing the outside views. */
  sources?: EpisodeSource[]
}

/** Words and turns: as long as the material, never longer. Pure. */
export function insightSize(outside: number, length: 'quick' | 'deep' = 'quick'): { words: number; turns: string; minutes: string } {
  if (length === 'deep') {
    if (outside >= 3) return { words: 1050, turns: '32 to 44 turns', minutes: 'about eight minutes' }
    if (outside === 2) return { words: 920, turns: '28 to 38 turns', minutes: 'about seven minutes' }
    if (outside === 1) return { words: 720, turns: '22 to 32 turns', minutes: 'about five and a half minutes' }
    return { words: 520, turns: '18 to 24 turns', minutes: 'about four minutes' }
  }
  if (outside >= 3) return { words: 540, turns: '16 to 24 turns', minutes: 'about three and a half minutes' }
  if (outside >= 2) return { words: 460, turns: '14 to 20 turns', minutes: 'about three minutes' }
  if (outside === 1) return { words: 350, turns: '12 to 16 turns', minutes: 'about two minutes' }
  return { words: 240, turns: '10 to 14 turns', minutes: 'under two minutes' }
}

function outsideBlock(outside: InsightPlan['outside'], shape: Shape): string {
  if (!outside.length) {
    return `OUTSIDE VIEWS: none this time. The web check passed nothing. Make the episode from THEIR THINGS alone: what the two have in common and the question it leaves. Say nothing about the outside world and leave "outside_facts" as [].`
  }
  return `OUTSIDE VIEWS (each was checked on the web; these are the only facts about the world in the episode):
${outside.map((o, i) => `${i + 1}. [${o.stance || `view ${i + 1}`}] ${o.claim}`).join('\n')}
- ${shape === 'fan' ? 'The views answer the question three different ways. Tell each casually in your own spoken words — NEVER recite the paragraph like an encyclopedia ("In Burbank in 1962, aeronautical engineer..."). Instead talk like a friend ("So back in \'62, Kelly Johnson\'s team is building..."). Then push on what each one costs, using only what the paragraphs say.' : outside.length > 1 ? 'The views answer the question differently. Tell each casually in your own spoken words — NEVER recite the paragraph like an encyclopedia ("In Burbank in 1962, aeronautical engineer..."). Instead talk like a friend telling a wild true story. Then let the other host challenge where each case breaks down against their things.' : 'Tell this case casually in your own spoken words — NEVER recite the paragraph like an encyclopedia. Talk like a friend telling a wild true story, then let the other host push back hard on where the case breaks down against their things.'}
- Add no name, number, date, quote or consequence that is not in the paragraph.`
}

export function buildInsightPrompt(plan: InsightPlan): string {
  const views = orderViews(plan.shape, plan.outside)
  const size = insightSize(views.length, plan.length ?? 'quick')
  const [tells, asks] = plan.lead === 'B' ? [HOSTS.B, HOSTS.A] : [HOSTS.A, HOSTS.B]
  const namedThing = plan.anchorTitle
    ? `Land the closing question squarely on "${plan.anchorTitle}" (what they are actively working on) — NEVER on a parked, older, or background project mentioned earlier for contrast. Name the actual thing ("${plan.anchorTitle}" or its concrete noun, e.g. "the rewrite", "the mix") and NEVER say "your project" or "your work".`
    : `Name the concrete noun from THEIR THINGS (e.g. "the rewrite", "the willow rail", "the border") and NEVER say "your project" or "your work".`
  const ending = plan.ending === 'question'
    ? `THE ENDING: one question for them to take away, said once by the last host as the final turn, and copied word for word into "carry".
- ${questionStyle(plan.past.length)}
- ${namedThing}
- Older or parked projects may feed into the episode as contrast or memory, NEVER as the final takeaway — do not distract them from what they are actively making.
- Keep it under 16 words, ONE clean spoken sentence — never a breathless two-part thesis ("Why did X, and what does that make you ask about Y?").
- It uses their nouns and a real tension in the material. It has NO "or" in it: never "A, or B?", never "X or Y?". It is not yes/no, not advice, not a task, not "what do you think".
- Bad: "Does the dog belong as a clue or as a weight?" Bad: "What would that cost your project?" Bad: "Why did Murch do X, and what does that ask about your book?" Good: "Which quiet room in The Quiet House is actually carrying the whole book?"
- Leave "carry_project" as "".`
    : `THE ENDING: one small step of under ten minutes on "${plan.anchorTitle}", said once by the last host as the final turn, and copied word for word into "carry".
- It may use ONLY what PROJECT STATE says. No chapter, page, scene, track, character or number that is not written there. If the state does not say enough to name a step, end on a question instead — squarely on "${plan.anchorTitle}", never on a parked/old project (under 16 words, one clause, naming the concrete thing, never "your project") — and leave "carry_project" as "".
- It is the next small piece of what their last words say they are doing, seen through this question. Not a new task, not a review or an audit, not "look at" or "think about". One plain sentence starting with a verb, under 22 words, one action. Nothing that takes more than ten minutes.
- Set "carry_project" to "${plan.anchorTitle}".`

  const past = plan.past.length
    ? `PAST EPISODES (ask a different question from every one of these):\n${plan.past.slice(0, 8).map(e => `- "${e.title}"${e.summary ? `: ${e.summary}` : ''}`).join('\n')}\n\n`
    : ''

  const showMemoryBlock = plan.showMemory?.length
    ? `RECENT SHOW MEMORY (callbacks allowed in 1 light clause if genuinely relevant, never repeat past takeaways):\n${plan.showMemory.slice(0, 4).map(m => `- "${m.title}"${m.anchorTitle ? ` (${m.anchorTitle})` : ''}${m.stances.length ? ` | stances: ${m.stances.join(' vs ')}` : ''}${m.carry ? ` | ended on: "${m.carry}"` : ''}`).join('\n')}\n\n`
    : ''

  const talkBackBlock = plan.talkBack
    ? `CONTINUITY FROM LAST TIME (they replied to a recent episode — pick up the thread):
- After "${plan.talkBack.episodeTitle}"${plan.talkBack.carry ? ` (which ended on: "${plan.talkBack.carry}")` : ''}, they talked back${plan.talkBack.count && plan.talkBack.count > 1 ? ` (${plan.talkBack.count} thoughts caught on the walk)` : ''}: "${scrubSaid(plan.talkBack.said)}"
- Open with a casual 1–2 turn nod to what they pushed back on — like two friends picking up a conversation from yesterday's walk — before letting today's thread take over. Never flatter them for replying; engage with the actual point they raised.\n\n`
    : ''

  const lastTryBlock = plan.lastTry
    ? `WHAT HAPPENED WHEN THEY TRIED LAST EPISODE'S STEP:
- Last time asked them to try "${plan.lastTry.carry}" on ${plan.lastTry.project}. Afterwards they updated: "${scrubSaid(plan.lastTry.said)}"
- Acknowledge how it actually went in 1 casual beat if it connects, without praise or verdict.\n\n`
    : ''

  const customBlock = plan.customPrompt
    ? `SUBJECT REQUESTED BY LISTENER (stay squarely on this — it is why they pressed play):\n"${plan.customPrompt}"\n\n`
    : ''

  const dossierSection = plan.dossierBlock
    ? `STUDIO DOSSIER & RECENT PIECES (creative compass for this deep-dive):\n${plan.dossierBlock}\n\n`
    : ''

  // Preserve 2–3 connected personal items so the Venn collision across their own
  // notes, reading, taste, and projects stays alive alongside the outside views.
  const focusedThings = plan.things.slice(0, 3)

  return `Write a sharp, gripping two-voice audio episode: ${HOSTS.A} and ${HOSTS.B}, two smart friends on a walk who love a surprising true story. It gives one person an insight about something they are making, and tests it against real people who handled the same question differently, so it never just agrees with them.

${talkBackBlock}${lastTryBlock}${customBlock}THEIR THINGS (what they said or saved). This is all you know about them:
${focusedThings.map(itemLine).join('\n')}
- Weave their things in CASUALLY as a friend who knows their work would ("that's the exact snag you hit in chapter two", "like those cedar tables you saw with the chisel marks under the apron"). NEVER recite dates or read a dossier ("In December, you noticed...", "Back in October, you caught..."). Never read it out: no quotation marks, no run of their words.
- Their words are rough speech. Say the sense, never "like", "yeah" or "I guess" from them.
- Keep its tense: "we're going to go for a walk" is not "you took a walk"; "I wonder if" is not "you decided". Leave out any detail you are not sure of.

THE QUESTION these raise together (a question any maker has met): ${plan.question}
${plan.shared ? `WHAT THEY PLAINLY SHARE: ${plan.shared}\n` : ''}
${dossierSection}${plan.state ? `PROJECT STATE (the only things you may say about where they are with it):\n${plan.state}\n- Say nothing about the project beyond this: not what is in it, not which part is next or done, not how far along, not who is in it. If this does not say it, it is not said.\n` : `PROJECT STATE: none. Say nothing about how far along anything is.\n`}
${outsideBlock(views, plan.shape)}

${past}${showMemoryBlock}${runBlock(plan.shape, tells, asks)}

THE TURN (the insight that makes them stop walking): do not just lay the views beside their notes and summarize them. Name the ONE non-obvious mechanism, hidden cost, or inversion that only shows up when their specific things collide with these views — something they could NOT get by rereading their own notes. Say it cleanly once in a line or two, then go straight to the ending with ZERO recap.

${ending}

HOW REAL SPOKEN RADIO SOUNDS (vs. AI essay-ping-pong — follow this cadence):
- Talk out loud, NEVER like an essay or Wikipedia card read aloud. Ban abstract academic jargon ("narrative cues", "conscious limit", "foreground event", "visual currency", "immense physical weight", "structural integrity") AND ban solemn aphorisms ("The missing piece creates the force.").
- ${asks} IS THE SKEPTIC IN THE ROOM — NEVER A YES-MAN. After ${tells} tells a case, ${asks} NEVER nods, summarizes, or echoes it ("Exactly.", "He just cut the building in half.", "He cut right into the flaw."). Instead, ${asks} pushes back on the premise — pointing out why that case might be a trap, an extreme stunt, or fail on the listener's actual material. That real pushback is what makes it a conversation instead of a lecture.
- Match this spoken texture (unrelated example — notice how ${HOSTS.B} actually pushes back instead of nodding):
  ${HOSTS.A}: "So back in '24, a clockmaker in Geneva gets sick of mainsprings snapping in the winter. Everyone else is forging thicker steel. He does the weird thing — drills tiny holes right through the thickest part of the plate so the metal has room to flex."
  ${HOSTS.B}: "Okay, neat trick — except drilling holes in a clock plate just sounds like a faster way to break it. Why didn't it?"
  ${HOSTS.A}: "Because the solid plate wasn't stronger, it was just trapping the stress in one corner. The Swiss plates with holes outlasted the solid ones by thirty years."
  ${HOSTS.B}: "Hold on, though — that only works if the stress actually moves through the whole plate. If it's stuck at a single joint..."
- Let the teller take a 35–65 word spoken run when telling a story, interrupted by crisp 8–22 word skeptical pushbacks or pivots — NEVER neat 25-word ping-pong essays back and forth.
- ZERO echo filler: never write a turn that just restates or admires the previous turn.
- ZERO closing recap: once the views have been told, never re-explain or summarize them before the ending.
- No comparisons of your own. Never "it's like…", "imagine…", "picture…", "think of it as…", no scene or metaphor the hosts make up, no stock phrase ("at the end of the day", "the tip of the iceberg", "moving the needle"). If a comparison helps, it is one of the OUTSIDE VIEWS and nothing else.
- No stock lines that announce the point: never "the insight here is", "the central question is", "all three come down to", "both come down to the same choice", "that raises a basic choice". Say the point itself.
- Nothing is invented: no fact about the world, no detail of their project, no character name, no number, no what they did, wanted, felt or feared. If they wrote "I wonder", say "you wondered".
- ${size.minutes}: about ${size.words} words, ${size.turns}. As long as the material needs and not a word longer.
- Natural speech with contractions. ${HOSTS.A} (the craft editor) is concrete, tactile, and focused on pacing, texture, and what is actually on the page or decks; ${HOSTS.B} (the cultural provocateur) brings sharp skepticism and tests every premise until it cracks. No flattery, no "fascinating". Never use theatrical debate labels ("I disagree", "fair enough", "you win that").
- Call the maker "you" when speaking about their things, otherwise "they". Never "our maker", never "the app", "the notes", "this episode".
- Say the project's title at most once, short.

${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{
  "title": "5–9 word title a stranger would click on, about the question",
  "summary": "1–2 plain sentences a stranger could read: ${summaryHint(plan.shape)}",
  "threads": ["2 to 3 short labels of the things connected"],
  "outside_lens": "${lensHint(plan.shape)}",
  "outside_facts": [${plan.outside.length ? 'each view you used, copied EXACTLY from OUTSIDE VIEWS above (without the [stance] tag)' : ''}],
  "carry": "the ending, word for word",
  "carry_project": "",
  "host_question": "One sharp question (under 18 words, ending in ?) that ${HOSTS.A} and ${HOSTS.B} want the maker to answer on their next update so the next episode goes deeper",
  "turns": [{"who": "A", "line": "..."}, {"who": "B", "line": "..."}]
}`
}

/** A line cut at a word, never mid-word: the card showed "…atm". Pure. */
export function cutAtWord(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, ' ')
  if (t.length <= max) return t
  const head = t.slice(0, max)
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '))
  if (stop >= max * 0.5) return head.slice(0, stop + 1)
  const space = head.lastIndexOf(' ')
  return `${(space > 0 ? head.slice(0, space) : head).replace(/[,;:\s]+$/, '')}…`
}
