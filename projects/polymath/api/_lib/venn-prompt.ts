/**
 * The podcast's script prompt. Split out of venn-podcast.ts (Dec 2026).
 * The takeaway is tried on one thing they're making now (venn-carry.ts).
 */

import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { HOSTS } from './walk-script.js'
import { makingBlock } from './venn-carry.js'
import type { CorpusBundle, VennMode } from './venn-corpus.js'
import type { Recipe } from './venn-recipe.js'

export type VennLength = 'quick' | 'deep'

export function buildVennPrompt(
  mode: VennMode,
  length: VennLength,
  corpus: CorpusBundle,
  customPrompt: string | null,
  recipe: Recipe | null = null,
): string {
  const isDeep = length === 'deep'
  const targetWords = isDeep ? 1350 : 720
  const turnRange = isDeep ? '50 to 66 turns' : '26 to 36 turns'
  const minutesLabel = isDeep ? '7-to-9-minute deep dive' : '4-to-5-minute walk'

  const modeDirective: Record<VennMode, string> = {
    venn: recipe?.anchor_title
      ? `MODE: ONE PROJECT, SEEN FROM FAR AWAY. The episode is about the project and problem in THIS EPISODE'S RECIPE below. Everything else in their world is side material.`
      : `MODE: MIDDLE OF THE VENN. Find the sharpest, non-obvious thread linking 2 to 3 seemingly unrelated things from their projects, notes, and taste. Do NOT pick the most obvious pairing — surface a hidden pattern they haven't named yet.`,
    project: `MODE: UNSTICK A PROJECT. Focus squarely on the FOCUS PROJECT below. Collide it with 1–2 unrelated pieces of their taste or older notes, and attack the real-world friction honestly (time, mess, setup, perfectionism) to find a surprising, low-friction way forward.`,
    weekly: `MODE: THIS WEEK'S SYNTHESIS. Weave together what they captured, worked on, and read recently. Spot the recurring question or contradiction they've been circling without realising it, and test it against an older note or favourite.`,
    custom: `MODE: BUILT AROUND ONE IDEA. Start from this: "${customPrompt ?? 'Connect the selected projects'}". It may be a request, or a thought the app showed them. Build the episode around it, pulling in their notes and taste for concrete friction.`,
  }

  const focusBlock = corpus.focusProjects
    .map(p => `- ${p.title} [${p.stage}]${p.description ? `: ${p.description}` : ''}${p.waiting ? ` (waiting on: ${p.waiting})` : ''}${p.lastCloseout ? ` | last stopped at: ${p.lastCloseout}` : ''}`)
    .join('\n')

  const otherBlock = corpus.otherProjects
    .map(p => `- ${p.title} [${p.stage}]${p.description ? `: ${p.description}` : ''}`)
    .join('\n')

  const recentNotesBlock = corpus.recentNotes
    .map(n => `- "${n.title}": ${n.body}`)
    .join('\n')

  const olderNotesBlock = corpus.olderNotes
    .map(n => `- "${n.title}" (earlier): ${n.body}`)
    .join('\n')

  const tasteBlock = corpus.taste.map(t => `- ${t}`).join('\n')
  const readingBlock = corpus.reading.map(r => `- ${r}`).join('\n')
  const pastBlock = corpus.pastEpisodes
    .map(e => `- "${e.title}"${e.summary ? `: ${e.summary}` : ''}${e.outside_lens ? ` | lens: ${e.outside_lens}` : ''}${e.carry ? ` | takeaway already used: "${e.carry}"` : ''}`)
    .join('\n')
  const pastCarries = corpus.pastEpisodes.map(e => e.carry).filter((c): c is string => !!c)
  const making = makingBlock(corpus.making)
  const recipeText = recipeBlock(recipe, corpus.lastTry)
  const makingTitles = corpus.making.map(p => `"${p.title}"`).join(', ')

  return `Write a sharp ${minutesLabel} two-voice audio episode. It is a WINDOW INTO ONE MAKER'S WORLD, made so a curious stranger would enjoy it as much as the maker would. The maker will listen, and so might their friends. Two hosts, ${HOSTS.A} and ${HOSTS.B}, use this one person's real projects, notes and taste as the case study for a question anyone who makes things has run into.

${modeDirective[mode]}

${recipeText}
${making ? `WHAT THEY'RE MAKING NOW (the takeaway is tried on one of these):\n${making}\n` : ''}
${focusBlock ? `FOCUS PROJECTS:\n${focusBlock}\n` : ''}
${otherBlock ? `OTHER PROJECTS IN THEIR WORLD:\n${otherBlock}\n` : ''}
${recentNotesBlock ? `RECENT THOUGHTS & NOTES:\n${recentNotesBlock}\n` : ''}
${olderNotesBlock ? `OLDER NOTES (use to challenge or contrast with their current self):\n${olderNotesBlock}\n` : ''}
${tasteBlock ? `4–5★ TASTE (books, films, music, art they love):\n${tasteBlock}\n` : ''}
${readingBlock ? `RECENT READING:\n${readingBlock}\n` : ''}
${pastBlock ? `PAST EPISODES ALREADY MADE. Ask a DIFFERENT question from every one of these, not the same question in new words. Bad, after "Why bakers stop trusting recipes": "Why every baker ends up ignoring the method". Also no repeated lens or takeaway:\n${pastBlock}\n` : ''}

WHO IT'S FOR — A STRANGER CAN FOLLOW IT:
- Talk to the audience, not just the maker. Call the maker "they" or "our maker" (never invent a name). Only now and then turn to them directly as "you".
- Assume the listener has never heard of any of these projects. The first time a project, note or favourite comes up, say what it is in one plain line ("they're writing a novel about a man who gets off the internet").
- Every specific needs a door out. Tie each one to something most people have felt: putting off the thing you care about most, loving work you'd never make yourself, a hobby that quietly became a chore. The specific is the window; the shared feeling is why a stranger keeps listening.
- Pick the angle a friend would tell someone else about at dinner, not the one that only makes sense from inside their head.

NOT AN ECHO CHAMBER:
- No flattery, no wonder at how interesting they are. Bad: "What a fascinating mind — the way they connect things is incredible." Good: "Honestly, this is the most normal thing in the world. Everyone has a project they only talk about."
- Say plainly when something is ordinary, when a habit looks like avoidance, or when an idea has been done before. Then say what would make it theirs.
- The hosts disagree for real at least twice, and one of them wins at least once.
- Treat the maker's taste as evidence, not as a mirror to admire.
- Never say what they feel, fear or want inside, or why they do something. A pattern in what they did is fair; the reason is theirs to say. Bad: "She's terrified the quilt won't count unless it's labelled." Good: "Two of her quilts stop at the same unfinished corner."

ABOUT THE WORK, NEVER ABOUT FILING:
- The question is about a craft problem inside the thing they're making: how a scene, a transition, a colour, a joint actually works. Never about how they file, save, archive, document, label, number or package their work, and never about the tools they keep notes in.
- Bad: "Why does every one of her quilts come with a written label?" Good: "How do you keep a quilt's colours balanced when you can only see one square at a time?"

HOST VOICES:
- ${HOSTS.A}: the tactile maker. Concrete, physical, impatient with theory. "Okay, but what does the ten-minute version look like tonight?"
- ${HOSTS.B}: the friendly skeptic and pattern-spotter. Finds where what they love and what they avoid don't match. "Wait, why does it need X before it can start?"

OUTSIDE LENS:
- Bring in ONE real, well-known practice, person, event or work ${recipe?.field ? `from ${recipe.field.toUpperCase()} (picked for this episode: don't swap it)` : 'from a field far from what they make'} that a stranger could look up. It should make the question bigger than this one person.
- It must work the SAME WAY as their problem while looking nothing like it. Not art, design, film, music, museums or archives. Bad, for a baker who can't get a loaf the same twice: "Another famous baker also struggled with consistency." (same surface) Good: "Hospitals cut surgical mistakes with a checklist read aloud before the first cut." (same problem, far away)
- It will be checked on the web before anyone hears it. Say it like an encyclopedia: only what a reference page plainly says, nothing bigger. Bad: "Bridge engineers have a strict rule to test every bolt three times." (no such rule) Bad: "The Tacoma Narrows Bridge was destroyed by the loudest wind ever recorded." (overstated) Good: "The Tacoma Narrows Bridge in Washington collapsed in 1940, four months after it opened, after twisting in the wind."
- The hosts say nothing about the lens beyond that one fact. Their opinions about it are fine.
- Never invent studies, statistics, quotes, dates or rules.

EPISODE ARC (${turnRange}, target ~${targetWords} words total):
1. THE HOOK: ${corpus.lastTry ? 'One or two turns on how the last thing to try went (see HOW THE LAST ONE WENT), then open' : 'Open'} on the question everyone recognises, shown through one concrete thing from this person's world. No welcome, no show name, no "today we're talking about".
2. THE WINDOW: Say in plain lines what they're making and what keeps coming back in their notes and taste, so a stranger is caught up.
3. THE FRICTION: ${HOSTS.B} names the tension; ${HOSTS.A} pushes back with something physical.
4. THE OUTSIDE LENS: ${formatLens(recipe)}${isDeep ? '\n5. GOING DEEPER: What breaks if they actually try this? What would they have to give up? Where does the outside lens stop fitting?' : ''}
${isDeep ? '6' : '5'}. THE TAKEAWAY (final 2–4 turns): ONE concrete thing to try in under 15 minutes (under 22 words)${making ? `, done ON ${recipe?.anchor_title ? `"${recipe.anchor_title}"` : `one thing they're making now (${makingTitles})`}, named in it. Build it from their last words on that project when there are some, so it's the next bit of real work seen through this episode's idea.${recipe?.anchor_title ? '' : " Not the same project as the last episode's takeaway, unless nothing else fits."} Bad: "Play a favourite song and refuse to give the quilt a label." (touches nothing being made) Good: "Re-cut the quilt's third square in the darker blue and pin it beside the first." Then one host says the version any listener could try on their own thing` : ', said so any listener could try their own version'}.
   - Real work on the thing, not an exercise beside it: a photo taken, a mark made, a transition run through, a paragraph written. Vary the kind of action from past takeaways.
   - Never tell them to strip out, stop or undo part of something they're making.
   - NEVER default to "write three sentences on a scrap of paper" or repeat any medium/action already used in PAST EPISODES${pastCarries.length ? ` (already used: ${pastCarries.slice(0, 5).map(c => `"${c}"`).join('; ')})` : ''}.

DELIVERY RULES:
- Natural speech with contractions, mostly 14 to 30 words a turn.
- Never say "the app", "the corpus", "this episode", "the Venn" or "notes app".
- No stage directions, no sound effects, no brackets.
- For anything about the maker's life, projects or notes, ONLY use what is written above. Never invent notes or projects.

${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{
  "title": "5–9 word title a stranger would click on, about the shared question, not a project name",
  "summary": "1–2 plain sentences a stranger could read: whose world, and the question everyone has",
  "threads": ["2 to 4 short labels of the exact projects/taste/notes connected"],
  "outside_lens": "One plain-English sentence naming the outside craft principle brought in",
  "outside_fact": "The one claim about the outside lens the hosts make, as one plain encyclopedia sentence: who or what, and what actually happened",
  "carry": "The one thing to try (under 22 words), matching the final turn${making ? ', done on one thing they are making now' : ', doable by any listener'}",
  "carry_project": "${making ? 'The exact title of the project the takeaway is tried on, copied from WHAT THEY\'RE MAKING NOW' : ''}",
  "turns": [{"who": "A", "line": "..."}, {"who": "B", "line": "..."}]
}`
}

/** How the outside lens section runs for this episode's format. Pure. */
export function formatLens(recipe: Recipe | null): string {
  if (recipe?.format === 'story') {
    return 'ONE TRUE STORY, TOLD IN FULL. The real case from the outside field, told properly: who, where, what went wrong, what they did, how it came out. Take several turns over it, then try it on their actual project.'
  }
  if (recipe?.format === 'book' && recipe.far) {
    return `A BOOK FROM THEIR LIST, TAKEN SERIOUSLY: ${recipe.far.text}. Say what the book is and one thing it really does (that is the outside fact, checked like any other), then what that move would do to their project. No flattery of the book.`
  }
  return 'The real practice from another field, and what it does to the question. Try it on their actual project.'
}

/** This episode's picked starting points (venn-recipe.ts). Pure. */
export function recipeBlock(recipe: Recipe | null, lastTry: CorpusBundle['lastTry']): string {
  const lines: string[] = []
  if (recipe?.anchor_title) {
    lines.push(`THIS EPISODE'S RECIPE (picked for this episode, don't swap any of it):`)
    lines.push(`- THE PROJECT: "${recipe.anchor_title}". The episode is about this one. The takeaway is tried on it.`)
    if (recipe.problem) lines.push(`- THE OPEN PROBLEM, in their own last words on it: "${recipe.problem}". Find the real craft problem in these words and ask about that.`)
    else lines.push(`- THE OPEN PROBLEM: they haven't said where they are on it. Ask about the craft of making the next piece of it: how one part actually gets made. Nothing about what goes with it or around it.`)
    if (recipe.far && recipe.format !== 'book') lines.push(`- ONE THING FROM ELSEWHERE IN THEIR WORLD: ${recipe.far.text}. Bring it in once, as a second angle on the problem, not as the topic.`)
    if (recipe.field) lines.push(`- THE OUTSIDE EXAMPLE COMES FROM: ${recipe.field}.`)
    lines.push('')
  }
  if (lastTry) {
    lines.push(`HOW THE LAST ONE WENT: the last episode asked them to try "${lastTry.carry}" on ${lastTry.project}. Afterwards they said: "${lastTry.said}". Start there, in their words, without praise or a verdict.`)
    lines.push('')
  }
  return lines.join('\n')
}
