/**
 * The podcast's script prompt. Split out of venn-podcast.ts (Dec 2026).
 * The takeaway is tried on one thing they're making now (venn-carry.ts).
 */

import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { HOSTS } from './walk-script.js'
import { makingBlock } from './venn-carry.js'
import type { CorpusBundle, VennMode } from './venn-corpus.js'
import type { Recipe } from './venn-recipe.js'
import { episodeArc, episodeSize } from './venn-arc.js'
import { formatDossierForPrompt } from './studio-routes.js'

export type VennLength = 'quick' | 'deep'

export function buildVennPrompt(
  mode: VennMode,
  length: VennLength,
  corpus: CorpusBundle,
  customPrompt: string | null,
  recipe: Recipe | null = null,
): string {
  const isDeep = length === 'deep'
  const size = episodeSize(isDeep, recipe?.format, recipe?.thread?.outside.length ?? 2)
  const thread = recipe?.thread ?? null
  // Their own words are read back: the pattern format and the thread format.
  const readsBack = !!recipe?.pattern || !!thread
  const minutesLabel = isDeep ? `${size.minutes} deep dive` : `${size.minutes} walk`

  const modeDirective: Record<VennMode, string> = {
    venn: recipe?.anchor_title
      ? `MODE: ONE PROJECT, SEEN FROM FAR AWAY. The episode is about the project and problem in THIS EPISODE'S RECIPE below. Everything else in their world is side material.`
      : `MODE: MIDDLE OF THE VENN. Find the sharpest, non-obvious thread linking 2 to 3 seemingly unrelated things from their projects, notes, and taste. Do NOT pick the most obvious pairing — surface a hidden pattern they haven't named yet.`,
    project: `MODE: GENUINE STUDIO DEEP-DIVE ON THE FOCUS PROJECT. Treat the FOCUS PROJECT below as the centerpiece of a warm, sharp, plain-English 5-minute walk conversation (never forced contrarianism, never a 1-minute surface skim):
- Act 1 (Inside the Real Work): Dig into its Creative Compass (what it really is, its live thematic questions, its taste DNA) and the actual pieces they've made so far.
- Act 2 (Timely Creative Angle): Surface dormant potential or a genuinely helpful direction BEFORE their next session (e.g. for a book rewrite: a thematic question worth holding before the second half; for a mix series: a fresh direction contrasting with recent sets; for visual art: an evocative pairing of ideas). ${HOSTS.A} and ${HOSTS.B} think out loud like two smart creative friends — genuine, plain English, zero gimmicks.
- Act 3 (Carry + Question Back): End with one vivid thought to sit with on the walk AND leave one pointed "host_question" they can answer in 15 seconds next time.`,
    weekly: `MODE: THIS WEEK'S SYNTHESIS. Weave together what they captured, worked on, and read recently. Spot the recurring question or contradiction they've been circling without realising it, and test it against an older note or favourite.`,
    custom: `MODE: BUILT AROUND ONE IDEA. Start from this: "${customPrompt ?? 'Connect the selected projects'}". It may be a request, or a thought the app showed them. Build the episode around it, pulling in their notes and taste for concrete friction.`,
  }

  const focusBlock = corpus.focusProjects
    .map(p => {
      const base = `- ${p.title} [${p.stage}]${p.description ? `: ${p.description}` : ''}${p.waiting ? ` (waiting on: ${p.waiting})` : ''}${p.lastCloseout ? ` | last stopped at: ${p.lastCloseout}` : ''}`
      const dossier = formatDossierForPrompt(p.dossier)
      const pieces = p.pieces?.length ? `Recent pieces made:\n    ${p.pieces.join('\n    ')}` : ''
      return [base, dossier ? `  ${dossier.replace(/\n/g, '\n  ')}` : '', pieces ? `  ${pieces}` : ''].filter(Boolean).join('\n')
    })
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
  const recipeText = recipeBlock(recipe, corpus.lastTry, mode === 'custom' && !!customPrompt)
  // One project, one problem: side material only gave the draft things to
  // wander off to, and Katie heard four topics in one walk.
  const anchored = !!recipe?.anchor_title
  const noProject = !recipe?.anchor_title && corpus.making.length === 0
  const makingTitles = corpus.making.map(p => `"${p.title}"`).join(', ')

  return `Write a sharp ${minutesLabel} two-voice audio episode. It is a WINDOW INTO ONE MAKER'S WORLD, made so a curious stranger would enjoy it as much as the maker would. The maker will listen, and so might their friends. Two hosts, ${HOSTS.A} and ${HOSTS.B}, use this one person's real projects, notes and taste as the case study for a question anyone who makes things has run into.

${modeDirective[mode]}

${recipeText}
${making ? `WHAT THEY'RE MAKING NOW (the takeaway is tried on one of these):\n${making}\n` : ''}
${focusBlock ? `FOCUS PROJECTS:\n${focusBlock}\n` : ''}
${!anchored && otherBlock ? `OTHER PROJECTS IN THEIR WORLD:\n${otherBlock}\n` : ''}
${!anchored && recentNotesBlock ? `RECENT THOUGHTS & NOTES:\n${recentNotesBlock}\n` : ''}
${!anchored && olderNotesBlock ? `OLDER NOTES (use to challenge or contrast with their current self):\n${olderNotesBlock}\n` : ''}
${!anchored && tasteBlock ? `4–5★ TASTE (books, films, music, art they love):\n${tasteBlock}\n` : ''}
${!anchored && readingBlock ? `RECENT READING:\n${readingBlock}\n` : ''}
${pastBlock ? `PAST EPISODES ALREADY MADE. Ask a DIFFERENT question from every one of these, not the same question in new words. Bad, after "Why bakers stop trusting recipes": "Why every baker ends up ignoring the method". Also no repeated lens or takeaway:\n${pastBlock}\n` : ''}

${thread ? `ONE THREAD, START TO FINISH (the most important rule):
- The whole episode is one question that their things raise together, said plainly in the first minute and answered by the last turns.
- It is made of exactly these: THEIR THINGS in the recipe (the source note and what it links to) and the OUTSIDE MATERIAL in the recipe. Nothing else: no other project, note or favourite of theirs, no second topic, no "speaking of", no coda for other listeners.
- Every turn moves the same question on. If a turn could be cut without losing the thread, cut it. If the material is thin, the episode is shorter; never pad it.` : noProject ? `ONE THREAD, START TO FINISH (the most important rule):
- The whole episode is one question sparked by one concrete thing in their note or favourite, or what they asked for. Say the question plainly in the first minute, and the last turns answer it.
- Only two things are in it: that one thing from their notes or favourites and ONE outside example. No second fact, no aside about another note or favourite of theirs, no "speaking of", no coda for other listeners.
- Every turn moves the same question on. If a turn could be cut without losing the thread, cut it.
- Bad: a fact about words, then their note on rain, then "think about their favourite film too", then a second fact, then "for anyone else at home…". Good: the concrete detail in their note, one true story that works the same way told properly, what it sparks for them, one tiny thing to try.` : `ONE THREAD, START TO FINISH (the most important rule):
- The whole episode is one question about one thing: the project in the recipe, or what they asked for. Say the question plainly in the first minute, and the last turns answer it.
- Only two things are in it: that one thing and ONE outside example. No second fact, no aside about another project, note or favourite of theirs, no "speaking of", no coda for other listeners.
- Every turn moves the same question on. If a turn could be cut without losing the thread, cut it.
- Bad: a fact about words, then the quilt, then "think about her note on tide pools", then a second fact, then "for anyone else at home…". Good: the quilt's problem, one true story that works the same way told properly, back to the quilt, one thing to try.`}

WHO IT'S FOR — A STRANGER CAN FOLLOW IT:
- Talk to the audience, not just the maker. Call the maker "they" (never invent a name, never "our maker", "someone", "this man", "this woman" or "a maker who": it sounds like they're being watched). Name the thing instead: "the quilt", "the novel". Only now and then turn to them directly as "you".
- Assume the listener has never heard of any of these projects. ${readsBack ? 'Name the project by its title only. Do not retell its plot or describe its characters: the hosts do not know them, and any detail not in the quotes is invented.' : 'Say what the project is in ONE plain line, once ("they\'re writing a novel about a man who gets off the internet"), then get on with it.'}
${thread
  ? `- THEIR THINGS ARE READ BACK ONCE EACH, in the opening: the source note first, then each linked thing, with its month ("in March you wrote", "in June you added"). The hosts talk TO them as "you" here, never "they said" or "the maker". After each has been read back once, never quote it again. Never say "their note says", "they logged" or "in their notes". For a list item or a project, say what it is and when; do not read it back as if it were a sentence they wrote.`
  : recipe?.pattern
  ? `- THEIR WORDS ARE READ BACK ONLY IN THE OPENING CONNECTION (their words from different months, put side by side, are the point of this episode). After that, never quote them again. Never say "their note says", "they logged", "in their notes" or "their last update": say "in March you said": in this opening the hosts talk TO them as "you", never "they said" or "the maker".`
  : `- DON'T READ THEIR WORDS BACK TO THEM. The maker will be listening and already knows what they wrote. Quote their own words at most once in the whole episode. Never say "their note says", "they logged", "in their notes" or "their last update". The new things are the outside example and the craft, so spend the time there.`}
- Every specific needs a door out. Tie each one to something most people have felt: putting off the thing you care about most, loving work you'd never make yourself, a hobby that quietly became a chore. The specific is the window; the shared feeling is why a stranger keeps listening.
- Pick the angle a friend would tell someone else about at dinner, not the one that only makes sense from inside their head.

NOT AN ECHO CHAMBER:
- No flattery, no wonder at how interesting they are. Bad: "What a fascinating mind — the way they connect things is incredible." Good: "Honestly, this is the most normal thing in the world. Everyone has a project they only talk about."
- Say plainly when something is ordinary, when a habit looks like avoidance, or when an idea has been done before. Then say what would make it theirs.
- The hosts see something differently for real at least once, and say why in a sentence of their own. They never announce it ("I disagree", "fair enough", "you win that" are banned).
- Treat the maker's taste as evidence, not as a mirror to admire.
- Never say what they feel, fear or want inside, or why they do something. A pattern in what they did is fair; the reason is theirs to say. Bad: "She's terrified the quilt won't count unless it's labelled." Good: "Two of her quilts stop at the same unfinished corner."
- A choice they've made and given a reason for stands. The hosts argue about HOW to do it well, never talk them out of it. Bad, after "the border has to stay red all the way round": "Maybe the border doesn't need to hold at all." Good: "So how do you keep a red border alive for forty squares without it going flat?"

ABOUT THE WORK, NEVER ABOUT FILING:
- The question is about a craft problem inside the thing they're making: how a scene, a transition, a colour, a joint actually works. Never about how they file, save, archive, document, label, number or package their work, and never about the tools they keep notes in.
- Bad: "Why does every one of her quilts come with a written label?" Good: "How do you keep a quilt's colours balanced when you can only see one square at a time?"

HOST VOICES (two sharp, witty creative sparring partners — think Song Exploder meets two studio friends at a pub, NEVER polite presenters or a gentle writers' workshop):
- ${HOSTS.A} (The Craft Editor): obsessed with texture, pacing, sequencing, and what is actually on the page, decks, or lens. Cuts through vague vibes with concrete studio pushes and dry wit.
- ${HOSTS.B} (The Cultural Provocateur): spots hidden contradictions between what the maker loves and what they're actually doing, and has explicit permission to CHALLENGE THE MAKER'S PREMISE OR BLIND SPOT ("Wait — what if the problem isn't the sister at all, what if the protagonist is just boring?"). Never nod politely like a cheerleader.
- OPENING HOOK (CRITICAL): NEVER open Turn 1 by flatly reciting the project status like a Jira ticket (BANNED: "Mix 03 is sitting on SoundCloud.", "Chapter five is stuck because...", "Small paintings sitting untouched for three weeks."). Open IN MEDIAS RES on the live creative knife-edge, a sharp contradiction, or a provocative claim that grabs the listener in the first 5 seconds.
- Sound alive: natural interruptions, quick reactions ("Wait—no, hold on.", "Hang on, listen to what you just said."), real curiosity, and genuine disagreement on creative choices. Let a good line land.
- Only problems they actually said. Never invent a worry, a flaw or a fix they didn't mention. Bad, when they said two chapters are done: "Stripping out all that padded filler is brutal work." Good: "Two chapters done. What does chapter three need to open on?"
- No staged arguments to fill time ("I disagree…", "Fair enough", "Wait, but…" then agreeing a line later). Disagree only when one host really sees it differently, and say why.
- Never say what they think, feel or are afraid of, and never judge their craft ("you treat brevity as proof of progress", "you cut out the atmosphere"). Say what they wrote and what the outside case shows. Describe their project only in words from its description, dossier, pieces, or their notes; never invent a plot, a character or a flaw.
- Quote only whole sentences from their words. Never read out a cut-off phrase.
- Describe their two quotes with their own nouns. If they said "canvas", never "paper"; if they said "background", never "ground" or "floor" unless they did. Do not join two notes with a story they didn't tell.
${(() => {
  const focusDossier = mode === 'project' ? corpus.focusProjects[0]?.dossier : null
  const hasAnchors = mode === 'project' && (focusDossier?.taste_anchors?.length ?? 0) > 0
  if (thread) {
    return `- Use no figure, height, distance, duration or date that isn't in an outside paragraph or in their words. Only those paragraphs were checked.
- Tell each outside case in your own spoken words, over several turns, using ONLY what its paragraph says: who, where, when, what happened, how it came out. Add no detail, number, consequence, comparison or quote of your own. The hosts' reactions and what it shows for the question are theirs to say; facts about the world are not. Never say where they are in the project beyond their words (which chapter is next, how much exists).`
  }
  if (hasAnchors) {
    return `- Spend at least HALF the episode unpacking the actual craft mechanics of the named touchstone (${focusDossier!.taste_anchors.join(', ')}) — what that artist actually did in the studio, what it cost them, and where it clashes with the maker's current approach. Do NOT just echo the maker's own notes back to them!
- Never invent fake statistics, dates, or quotes — stick to well-known, verifiable craft choices of that artist.`
  }
  return `- Use no figure, height, distance, duration or date that isn't in the checked fact sentence or in their words. Only that one sentence is checked.
- About the outside example, say only what the checked sentence says, once, then one short line on what it means for their work. Do not explain how it works, add a consequence, a number or a comparison ("an hour of sound over four bars", "air carries zero pounds of gravel" were made up). Never say where they are in the project beyond their quotes (which chapter is next, how much exists).`
})()}
- Never give a reason for something in their notes ("because the free evening ended", "the boundary blurred too early") or link their things with a story ("Austria was white, so the plan is to drop white"). Say what they plainly share in the words they used, as a guess, and ask.
- Say the project's title at most once, short, with no dash or subtitle ("your DJ series", not the full title). Never say "visual archive" or any title-like phrase from its description.
- The takeaway must follow from what the outside example shows. If the example is about keeping things apart, never tell them to blend.
- Keep their hedges. If they wrote "I wonder", "maybe" or "I think", say "you wondered" or "you thought", never that they did it. Bad, from "I wonder if saying less would help": "You started paring the text back."
- Say the outside fact and the takeaway in your own spoken words, once. Never read either sentence out exactly as it appears in the JSON fields. The title claims no more than the summary: if the summary says "might", so does the title.

${(() => {
  const focusDossier = mode === 'project' ? corpus.focusProjects[0]?.dossier : null
  const anchors = focusDossier?.taste_anchors ?? []
  if (thread) return outsideMaterialBlock(thread.outside)
  if (mode === 'project' && anchors.length > 0) {
    return `CREATIVE LINEAGE LENS (use their own named touchstones — ZERO random unrelated trivia like architecture or bridges):
- The maker explicitly named these touchstones: ${anchors.join(', ')}.
- Pick ONE of those touchstones and talk like two insiders who genuinely know that artist's craft: unpack ONE real, verifiable creative choice or constraint that artist is famous for, argue over whether it actually solves or breaks the maker's live tension, and give the maker an outside perspective they could NOT get by re-reading their own notes.
- Stay 100% inside the world of this medium and its lineage — never break the spell with a random Wikipedia fact from an unrelated field.
- Put that single verifiable claim in "outside_fact" as one plain sentence.`
  }
  return `OUTSIDE LENS:
- Bring in ONE real, well-known practice, person, event or work ${recipe?.fields && recipe.fields.length > 1 ? `from ONE of these fields: ${recipe.fields.map(f => f.toUpperCase()).join('; ')}. Pick the field with a real case that works most like their problem, not the one that sounds cleverest` : recipe?.field ? `from ${recipe.field.toUpperCase()} (picked for this episode: don't swap it)` : 'from a field far from what they make'} that a stranger could look up. It should make the question bigger than this one person.
- It must work the SAME WAY as their problem while looking nothing like it. Not art, design, film, music, museums or archives. Bad, for a baker who can't get a loaf the same twice: "Another famous baker also struggled with consistency." (same surface) Good: "Hospitals cut surgical mistakes with a checklist read aloud before the first cut." (same problem, far away)
- It will be checked on the web before anyone hears it. Say it like an encyclopedia: only what a reference page plainly says, nothing bigger. Bad: "Bridge engineers have a strict rule to test every bolt three times." (no such rule) Bad: "The Tacoma Narrows Bridge was destroyed by the loudest wind ever recorded." (overstated) Good: "The Tacoma Narrows Bridge in Washington collapsed in 1940, four months after it opened, after twisting in the wind."
- The hosts say nothing about the lens beyond that one fact. Their opinions about it are fine.
- Never invent studies, statistics, quotes, dates or rules.`
})()}

EPISODE ARC (${size.turns}, about ${size.words} words in all.${thread ? ' Write the full length: it has the material for it. Every minute comes from their things and the outside cases, never from invention.' : recipe?.format === 'pattern' ? ' This one is short on purpose: say only what is true and checked, and stop. Do not pad it.' : ' Drafts keep coming out a third short: write the full length, a short episode ends the walk early'}):
${episodeArc({
  format: recipe?.format ?? 'question',
  deep: isDeep,
  lastTry: !!corpus.lastTry,
  lens: formatLens(recipe, noProject),
  noProject,
  studioDeepDive: mode === 'project' && (corpus.focusProjects[0]?.dossier?.taste_anchors?.length ?? 0) > 0,
})}

${noProject
  ? `THE TAKEAWAY: ONE tiny, concrete creative thing they can make or try in 10 minutes with zero setup (under 22 words), sparked directly by their note or favourite. It is ONE plain sentence that starts with an action verb and does one thing (no "and" joining two actions); read it aloud and check it is grammatical. The episode ends on it, said once in one natural turn, the way a friend would suggest it, never like homework or a writing prompt, and no extra line for other listeners.
   - Pick a zero-setup medium doable on a walk, train, or sofa with just a phone or pocket notebook: a 60-second voice note/story, one phone photo (the start of a small visual series), 3 sentences or a short list of questions, or a tiny 3-item curation (3 tracks, 3 quotes, 3 places).
   - Do NOT suggest studio crafts (painting a canvas, woodworking, studio recording) unless their own notes already mention that medium.
   - Keep it tied to the concrete thing in their note or favourite: no clichés, no generic advice, no "tonight", no invented tools or materials.
   - Vary the medium and never repeat any medium/action already used in PAST EPISODES${pastCarries.length ? ` (already used: ${pastCarries.slice(0, 5).map(c => `"${c}"`).join('; ')})` : ''}.`
  : (mode === 'project' && corpus.focusProjects[0] && (corpus.focusProjects[0].pieces?.length ?? 0) === 0)
  ? `THE TAKEAWAY: ONE tiny, zero-setup creative provocation or walk observation doable with just a phone or pocket notebook (under 22 words) — NEVER studio homework, printing, buying supplies, or multi-step chores. It is ONE plain sentence (either a sharp walk question or a single tiny observation/phone-photo action) that sounds like a friend tossing you a spark on a walk, never an art-school assignment.
   - Keep it tied to the concrete thing in their note, dossier, or favourite: no clichés, no generic advice, no "tonight", no invented tools or materials.
   - Vary the medium and never repeat any medium/action already used in PAST EPISODES${pastCarries.length ? ` (already used: ${pastCarries.slice(0, 5).map(c => `"${c}"`).join('; ')})` : ''}.`
  : `THE TAKEAWAY: ONE concrete thing to try in under 15 minutes (under 22 words)${making ? `, done ON ${recipe?.anchor_title ? `"${recipe.anchor_title}"` : `one thing they're making now (${makingTitles})`}, named in it. Build it from their last words on that project when there are some, so it's the next bit of real work seen through this episode's idea.${recipe?.anchor_title ? '' : " Not the same project as the last episode's takeaway, unless nothing else fits."} Bad: "Play a favourite song and refuse to give the quilt a label." (touches nothing being made) Good: "Re-cut the quilt's third square in the darker blue and pin it beside the first."` : ', said so any listener could try their own version'}. It is ONE plain sentence that starts with an action verb and does one thing (no "and" joining two actions); read it aloud and check it is grammatical. The episode ends on it, said once in one natural turn, the way a friend would put it, not read out like an instruction twice: no extra line for other listeners.
   - The work is theirs to fill. Name the action and the part; never add a character, plot point, colour, track or object of your own. Bad: "Write chapter four's first page and give the baker a broken oven." Good: "Write chapter four's first page with the oven from chapter one still in the room."
   - Real work on the thing, not an exercise beside it: a photo taken, a mark made, a transition run through, a paragraph written. Vary the kind of action from past takeaways.
   - Never paste the project's title into the sentence as a label ("the next Abstract Art canvas"): say "your painting", "the book", "the mix".
   - Doable now in ten minutes with what they have: never "tonight", never "using only the X", and no object, character or detail of your own.
   - Add nothing they didn't say: no material, colour, tool, number or technique of your own ("raw umber", "on beat one"). Use only the nouns in their words and the project.
   - Never tell them to strip out, stop or undo part of something they're making.
   - Older, parked, or composting projects may feed into the conversation as contrast or memory, NEVER as the closing takeaway or "host_question" — keep the ending squarely on what they are actively making so it never distracts.
   - NEVER default to "write three sentences on a scrap of paper" or repeat any medium/action already used in PAST EPISODES${pastCarries.length ? ` (already used: ${pastCarries.slice(0, 5).map(c => `"${c}"`).join('; ')})` : ''}.`}

DELIVERY RULES:
- Natural speech with contractions, mostly 14 to 30 words a turn, with the odd one- or two-word reaction.
- Never say "the app", "the corpus", "this episode", "the Venn", "notes app", "our maker", "their note" or "logged".
- Never say they are worried, anxious, dreading or scared. Say what they did or said.
- No stage directions, no sound effects, no brackets.
- For anything about the maker's life, projects or notes, ONLY use what is written above. Never invent notes or projects.

${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{
  "title": "5–9 word title a stranger would click on, about the shared question, not a project name",
  "summary": "1–2 plain sentences a stranger could read: ${noProject ? 'the concrete thing in their note or favourite (never \\"someone\\" or \\"a maker who\\")' : 'the thing being made (by name, never \\"someone\\" or \\"a maker who\\")'}, and the question everyone has. Never name the hosts and never write \"they ask\": say what the question is, and make no claim the checked fact doesn't back",
  "threads": ["2 to 4 short labels of the exact projects/taste/notes connected"],
  "outside_lens": "One plain-English sentence naming the outside craft principle brought in",
  ${thread
    ? `"outside_facts": [${thread.outside.length ? 'each outside paragraph the hosts used, copied EXACTLY from OUTSIDE MATERIAL above, no more than two' : ''}],`
    : `"outside_fact": "The one claim about the outside lens the hosts make, as one plain encyclopedia sentence: who or what, and what actually happened",`}
  "carry": "${noProject ? 'The one tiny thing to make or try in 10 minutes (under 22 words), matching the final turn, sparked by their note or favourite' : `The one thing to try (under 22 words), matching the final turn${making ? ', done on one thing they are making now' : ', doable by any listener'}`}",
  "carry_project": "${making ? 'The exact title of the project the takeaway is tried on, copied from WHAT THEY\'RE MAKING NOW' : ''}",
  "host_question": "One sharp, friendly question (under 18 words, ending in ?) that ${HOSTS.A} and ${HOSTS.B} want the maker to answer on their next update so the next episode can go even deeper",
  "turns": [{"who": "A", "line": "..."}, {"who": "B", "line": "..."}]
}`
}

/** How the outside lens section runs for this episode's format. Pure. */
export function formatLens(recipe: Recipe | null, noProject = false): string {
  if (recipe?.format === 'story') {
    return noProject
      ? 'ONE TRUE STORY, TOLD IN FULL. The real case from the outside field, told properly: who, where, what went wrong, what they did, how it came out. Take several turns over it, then turn back to what it sparks from their note or favourite.'
      : 'ONE TRUE STORY, TOLD IN FULL. The real case from the outside field, told properly: who, where, what went wrong, what they did, how it came out. Take several turns over it, then try it on their actual project.'
  }
  if (recipe?.format === 'pattern' && recipe.pattern) {
    return 'ONE TRUE CASE where a maker or a field had the same habit, told in a few turns: who, what the habit was, and what it did to the work, good or bad. The habit in the case must work like THE PATTERN (it repeats, it comes back to the same thing), whatever it looks like on the surface. This is the outside fact, checked like any other.'
  }
  if (recipe?.format === 'book' && recipe.far) {
    return noProject
      ? `A BOOK FROM THEIR LIST, TAKEN SERIOUSLY: ${recipe.far.text}. This book, not another of their favourites. Say what the book is and one thing it really does (that is the outside fact, checked like any other), then what that move sparks from their note. No flattery of the book.`
      : `A BOOK FROM THEIR LIST, TAKEN SERIOUSLY: ${recipe.far.text}. This book, not another of their favourites. Say what the book is and one thing it really does (that is the outside fact, checked like any other), then what that move would do to their project. No flattery of the book.`
  }
  return noProject
    ? 'The real practice from another field, and what it does to the question. Turn it back to what their note or favourite sparks.'
    : 'The real practice from another field, and what it does to the question. Try it on their actual project.'
}

/** What they keep doing and where it shows, for the 'pattern' format. Pure. */
export function patternLines(p: { name: string; evidence: string[] }): string {
  return [
    `- A THEME THE APP THINKS RUNS THROUGH THEIR NOTES (it may be loosely worded, or wrong): "${p.name}"`,
    `- THEIR OWN WORDS, from different months, in order:\n${p.evidence.map(e => `  * ${e}`).join('\n')}`,
    '- This episode tells them one thing back that they have never said in one sentence: what TWO OR THREE of these captures have in common. Find it in their words, not in the theme above. Use only the captures that truly belong together and ignore the rest; if none do, say the one thing the most recent ones are circling.',
    '- Say it the way a friend who has been listening would: "In March you said X. In September, Y." and then ask what the two have to do with each other. Never say they are "the same thing". Quote their words exactly and briefly (under twelve words each, copied from above, in quote marks), with the month. Any other quoted words are an error.',
    '- Never say why they do it or what they feel. Say what they said and where it repeats. It is a pattern, not a flaw and not a gift: no praise, no diagnosis, no advice yet.',
  ].join('\n')
}

function fieldLine(recipe: Recipe): string {
  if (recipe.fields && recipe.fields.length > 1) return `- THE OUTSIDE EXAMPLE COMES FROM ONE OF: ${recipe.fields.join('; ')}. Pick the one with a real case that works most like their problem.`
  return recipe.field ? `- THE OUTSIDE EXAMPLE COMES FROM: ${recipe.field}.` : ''
}

/** This episode's picked starting points (venn-recipe.ts). Pure. */
export function recipeBlock(recipe: Recipe | null, lastTry: CorpusBundle['lastTry'], aboutTheirIdea = false): string {
  const lines: string[] = []
  // They chose what the episode is about: the project is only where the
  // takeaway lands, not the subject.
  if (recipe?.anchor_title && aboutTheirIdea) {
    lines.push(`THIS EPISODE'S RECIPE (picked for this episode, don't swap any of it):`)
    lines.push(`- THE SUBJECT is what they asked for above. Stay on it.`)
    lines.push(`- THE TAKEAWAY is tried on "${recipe.anchor_title}", something they're making now. Only bring the project in at the takeaway, unless the subject is about it.`)
    lines.push(fieldLine(recipe))
    lines.push('')
  } else if (recipe?.thread) {
    lines.push(threadBlock(recipe))
    lines.push('')
  } else if (recipe?.anchor_title) {
    lines.push(`THIS EPISODE'S RECIPE (picked for this episode, don't swap any of it):`)
    lines.push(`- THE PROJECT: "${recipe.anchor_title}". The episode is about this one. The takeaway is tried on it.`)
    if (recipe.problem) lines.push(`- THE OPEN PROBLEM, in their own last words on it: "${recipe.problem}". Find the real craft problem in these words and ask about that.`)
    else lines.push(`- THE OPEN PROBLEM: they haven't said where they are on it. Ask about the craft of making the next piece of it: how one part actually gets made. Nothing about what goes with it or around it.`)
    lines.push(fieldLine(recipe))
    if (recipe.pattern) lines.push(patternLines(recipe.pattern))
    lines.push('')
  }
  if (lastTry) {
    lines.push(`HOW THE LAST ONE WENT: the last episode asked them to try "${lastTry.carry}" on ${lastTry.project}. Afterwards they said: "${lastTry.said}". Start there, in their words, without praise or a verdict.`)
    lines.push('')
  }
  return lines.join('\n')
}

/** What the researcher found, checked on the web, for the thread format. Pure. */
export function outsideMaterialBlock(outside: string[]): string {
  if (!outside.length) {
    return `OUTSIDE MATERIAL: none this time. The web check passed nothing, so make the episode from THEIR THINGS alone. Say nothing about the outside world and leave "outside_facts" as [].`
  }
  return `OUTSIDE MATERIAL (each paragraph was checked on the web; use these and nothing else from outside):
${outside.map((o, i) => `${i + 1}. ${o}`).join('\n')}
- Use ${outside.length === 1 ? 'this case' : 'both cases'}, each told once. They are the only facts about the world in the episode: invent no other, and add no number, name, date or detail that isn't in the paragraph.
- A case may fit their question loosely. Say how it fits and where it doesn't, plainly. Never claim it matches their situation more than it does.`
}

/** The source note, what it links to, and the app's guess at the question. Pure. */
export function threadBlock(recipe: Recipe): string {
  const t = recipe.thread!
  const line = (i: { kind: string; title: string; said: string; month: string }, label: string) => {
    const when = i.month ? ` (${i.month})` : ''
    if (i.kind === 'memory') return `- ${label}, a note${when}: "${i.said}"`
    if (i.kind === 'list_item') return `- ${label}, on their lists${when}: ${i.title}. ${i.said}`
    return `- ${label}, a project of theirs: ${i.title}. ${i.said}`
  }
  const lines = [
    `THIS EPISODE'S RECIPE (picked for this episode, don't swap any of it):`,
    `- THEIR THINGS. The first is the SOURCE: the episode starts from it. The others were found to link to it by meaning, so they may fit loosely; use what truly fits, skip what doesn't.`,
    line(t.trigger, 'SOURCE'),
    ...t.links.map((l, i) => line(l, `LINKED ${i + 1}`)),
    t.question ? `- THE APP'S GUESS AT THE QUESTION THEY RAISE TOGETHER: "${t.question}". Sharpen it or replace it with what the words actually share.` : `- THE QUESTION: work out what these share and ask that, as a question any maker has met.`,
  ]
  if (recipe.anchor_title) {
    lines.push(`- THE TAKEAWAY is tried on "${recipe.anchor_title}", the thing they're making that is nearest to this.${recipe.problem ? ` Their last words on it: "${recipe.problem}".` : ''} Only bring the project in at the takeaway, unless one of THEIR THINGS is it.`)
  }
  return lines.join('\n')
}
