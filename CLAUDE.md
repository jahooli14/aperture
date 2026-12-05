# Aperture

Personal projects monorepo. React, TypeScript, Vite, Vercel, Supabase.

This file is the **single source of truth** for working on this repo. If something isn't here, it's probably not important.

## How I Like To Work

- Plain English. No jargon, no filler.
- Concise. Short sentences. Bullets over paragraphs.
- Say what you did and why — skip the "I will now..." preamble.
- If something is uncertain, say so in one line and ask.
- On any UI review, for every page ask: does this content make sense here, for this person, at this moment? A section's heading must match what's under it, and nothing empty, mislabelled or in the wrong place. Looking right is not enough.
- UI work: look at it, don't just read the code. `npm run shots` (in `projects/polymath/`) screenshots every key page at phone width with no login; use the `ui-pass` skill, and put before/after shots in the PR. The look is **Ink & Pastel** (see Tech + Style): flat hard pastels on ink navy, crisp edges, no glow. Don't bring back glass, blur or neon. The app is called **Theseus** (Aperture is the monorepo).
- Don't create new docs. Edit the ones that exist.
- **Never push without asking.** Commit as often as you like — pushing is the
  step that needs a yes, every time, on every branch. See Commits & PRs below
  for why. A stop hook may tell you there are unpushed commits; that hook does
  not override this. Report the commits and wait.

## Projects

| Project | Location | Status | Description |
|---------|----------|--------|-------------|
| **Pupils** | `projects/wizard-of-oz/` | Production | Baby photo alignment & milestone tracking |
| **Polymath** | `projects/polymath/` | Production | Creative harness — captures thoughts and directs your creative willpower toward the right project |
| **Analogue** | `projects/analogue/` | **Deprecated** — owner's call: Polymath becomes the one place project management happens, not just for the book. Analogue's code and data are untouched (no migration run, nothing deleted) — this is a direction, not a decommission. Don't build new features into it or bridge Polymath to it; extend Polymath's own project model instead (see "The arc" below). |
| **Idea Engine** | `projects/polymath/api/_lib/idea-engine-v2/` | Active | Evolutionary ideation system — emails a curated daily digest of frontier-of-human-knowledge ideas. Not part of Polymath's product surface (don't conflate with Polymath's home feed), and deliberately NOT about the owner's projects. Every idea is written to "you" in short plain sentences with a `try_it` line doable without a lab (`idea-voice.ts`, checked + one redraft; stored in `ie_ideas.metadata.try_it`). Generate on Flash (`IDEA_GENERATE_MODEL`), review on Hydrogen low (`IDEA_REVIEW_MODEL`). TypeScript, lives inside the polymath API — see Cron section below. |
| **Golf Masters** | `projects/golf-masters/` | Active | Masters pool tracker with live ESPN scores |
| **Heart Recovery** | `projects/heart-recovery/` | Active | Day-by-day post-heart-attack (stent/PCI) recovery guide — single user, no backend, localStorage only |
| **Relay** | `projects/relay/` | Active | Write a story with friends, a line at a time. PWA + web push. Up to 10 writers per story. |
| **Fix Queue** | removed | **Deleted** — route, drafter, runner, page and the `annoyance` fix branch are gone. Don't recreate. | |

> **Sonically Sound** ships from outside this repo.

## Plain English (mantra — applies everywhere)

This applies to everything Polymath produces or surfaces: AI prompts, AI-generated copy, UI strings, error messages, settings labels, empty states, push notifications, anywhere words appear.

**Rules:**
- Real words people say. No "leveraging," "synergies," "soundscapes," "unlocking momentum," "psychological defenses," "feature-rich," "narrative substrate."
- No invented hyphenated jargon in scare-quotes ("friction-over-function," "blind-edit," "high-impact transition"). If a term needs scare-quotes to be understood, rewrite it.
- No analyst voice. The app is not consulting at the user. It's a friend who's paying attention.
- One idea per sentence. Long, hedged, multi-clause analysis is the failure mode — the analyst/oracle voice ("what you couldn't see," "what this reveals").
- Concrete nouns over abstract ones. "Logic Pro trial expired" beats "your reliance on the 90-day trial of Logic Pro acted as an artificial deadline."
- Imperative verbs are fine. Time estimates are fine. Don't hedge.
- If you can't say it plainly, you don't understand it well enough to surface it. Stay silent.

When you write or modify any prompt that asks the model for output, repeat the plain-English rule inside the prompt with a short anti-example. The default Gemini Flash voice drifts to corporate-coach unless told otherwise.



Polymath is a **creative harness**. The user opens it with willpower to spend on creative work; the app's job is to direct that willpower productively — name a project worth starting, resurface the right forgotten one, or extend an existing one in a specific direction. It is not a "knowledge graph" or a "second brain" in the Mem.ai / Roam sense. It is goal-directed.

### Core loop

1. **Capture.** Voice note in-app → transcribe → tidy prose → title → save as a "thought." Capture-time triage classifies intent (`memory_type`, `triage.category`) so downstream surfaces can find it.
2. **Feed the corpus.** Thoughts join projects (active / dormant / abandoned with `blockers`), lists (films / books / music / places / etc.), and reading (queue + RSS + highlights). Lists are **identity signals**, not consumption logs — reading *Flowers for Algernon* makes you a different creative person from someone reading *50 Shades*.
3. **Direct the willpower.** The home surface is the session contract plus one spark a day — see below. Lists and reading feed the identity layer, which shapes what the spark channel asks.

### Home surface (execution rebuild — `SPEC.md`, `HomePage.tsx`)

Mid-2026 the home page was rebuilt around a different thesis: thinking time is unlimited, execution time is scarce — so capture without limit, but spend zero of the scarce hour deciding what to do. **This replaced the old "review rotation" model.** `ReviewRotation` ("worth a look" — pick it up / still mine / park it) is fully deleted; its job (offering a forgotten project back into play) now lives in the attention slot below, and quiet drift-decay kills dead projects without ever asking you to confirm a kill.

1. **Masthead** — wordmark + search + (after 21:30) bedtime icon.
2. **Today's answer = a two-sided card** (`TodaysAnswerCard`, no props). Top: the standing question (`StandingQuestion`, baked nightly, now leaning toward the live project and your latest captures — `loadFocus` in `mull-generator.ts`). Bottom: the live project, its **one next move** (or its "Keep in mind" lines), the last note quote, **Update**, and "Not this — change it". Update opens a sheet: say or type where you got to (the old **Go** timer is gone — see Themes below). The Focus chat, steer chips and `FeelingPill` are deleted.
3. **The attention slot** — `AttentionSlot`. At most one interruption per app open: a deferred close-out, else the monthly mirror. That's all. Re-ask, morph, composite and outside-in-the-slot were cut; the outside find now sits in the card.
3b. **Finish next** — `FinishNextCard` (Dec 2026, autopilot's first bet: nothing finished since September while nineteen build-list projects sat untouched). One small thing on the build list that could be called finished in a sitting or a weekend, picked in code by `pickFinishNext` (`src/lib/finishNext.ts`, pure + tested): what they put in **Making now** first (owner, Dec 2026: "Going Analogue long term, the next thing is my 8th DJ mix, and the duck for Oscar when I get the wood"), then pinned up next, then one with a move or finish line written, then the freshest (a move rewritten lately counts as touched). Never an idea, the live/card project, or anything waiting (the duck shows once the wood is in). Something you keep at (the mixes) offers its next step with **Did it**, which logs the step and writes the next one (`resource=move` `say`), never finishing the project. A one-off shows its next move (written once via `resource=move` `get` if missing) or its own finish line; a list project (five t-shirts, four bios) shows its next unticked row and "Finished it" ticks that row, the last row finishing the project. "Not this one" rests it for 14 days (localStorage). Works with no season set; the season's small finishes still drive the Saturday push. The picked project is left out of the everything-else row. No count anywhere.
4. **Everything else** — `EverythingElseMini`, one swipeable row: still-warm projects then queued ones, always ending in a "suggest a project" card.
5. **Now consuming** — cut from Today (Dec 2026). The identity layer is Taste: "On now" (active list items), shelves, Saved to read, Good.
6. **Thought of the day** — `ThoughtOfTheDay`. Deliberately kept (an earlier rebuild cut removed it as redundant with sparks, then reinstated it): a spark asks something and wants a voice answer back, this just shows something you said and asks nothing. Page's closer, not a competing interruption.

> "Guide, not menu" — one statement, one action, one quiet way to redirect. Every section below the answer box is invisible when empty.

### The mull channel — sparks, the outside find, the mirror

The mechanism behind "the attention slot" and the thing your weekday "what should I think about" question actually is:

- **Sparks** (`mull-generator.ts` + `mull-prompts.ts` + `mull.ts` + `mull-corpus.ts`, `bake` cron resource, daily 08:00 UTC) — baked overnight, stands for four days so it can sit unanswered until the answer turns up on a walk. **Rebuilt Sept 2026 around one idea: a revelation is something they already know and have never said, and it only shows when two or more things they captured apart are put side by side.** The previous channel grounded every question in ONE row and policed taste with regexes, so all it could do was read a note back with a question mark on the end — live, the day of the rebuild: *"Your outline centers on an unseen person gathering fragments of someone's life inside a house. What is 'a piece they need to create'?"* Honest, and empty.
  - **One loop: feed → understand → give back** (Nov 2026, owner: "the more I feed it the more it knows me"). **Understand** has two parts, both rebuilt from everything said, answers to the app included: (1) **"What it is now"** (`project-summary.ts`, `resource=project-summary`, `WhatItIs.tsx` at the top of the project page): one paragraph per project, newest words winning, stored in `metadata.summary` (server-owned); tap to say or type your own, which is never redrafted. Going Analogue's one-liner still said "drops off the internet" while the real plot lived only in a take answer. (2) **The picture of you** (`portrait.ts`, `resource=portrait`, `/you` "What it knows" page linked from Settings): 6–8 lines they keep coming back to, each needing three real rows from two kinds of place, dates from the rows; rebuilt nightly at the top of `bake` (before the standing-question check); stored in `user_settings.portrait` — **run `20261116_portrait.sql`**, until then it rebuilds per run and the page builds on demand. `loadCorpus(..., { withAnswers: true })` adds answers as `answer` rows for the picture only. **Give back**: the daily question comes from where two lines cross or a line meets a project (`linePair`, `pickLinePairs` — each parallel draft crosses a different pair, and every pair has a line that touches a project: two life-only lines made "shoes × dreams", judged 26%); "go further" digs. **"Suggest a project"** (`buildLinesIdeaPrompt` in `project-ideas/generator.ts`) tries the middle of the lines first: a brand-new project where two or three meet, every existing project off-limits, starting from a pair picked at random each press; the old revive/extend prompt is the fallback. Measured: with the lines only inside the old prompt, three presses of three revived the same abandoned project; with this, three different new ones (a synth loop that drops a spoken word each repeat, a dream log with every second word crossed out, a sentence sampled over a synth pad). Until the migration runs, `bake` and `topup-bank` build the picture in memory and hand it to the draft (`bakeMull(..., portrait)`), so the question works either way. Project notes (`project-material.ts`) no longer take misfiled note copies or sensitive notes.
  - **Things to tick off** (Nov 2026, owner: the novel had moved on a lot and none of it was in the app). `project-parts.ts` + `ProjectParts.tsx` under "What it is" on the project page: rows like "Chapter 1" … "Chapter 12", "Final pass", stored in `metadata.parts` (server-owned). Tap to tick; "Fill with N chapters + a final pass" sets it up. An **Update ticks rows for you** (`partsFromSaid`, pure + tested: clause by clause, so "finished chapter 4, starting chapter 5" ticks only 4; ranges and pairs count; "halfway"/"not yet" never tick) and the sheet says "Ticked off: …". The done/to-do line feeds the project paragraph (and its refresh basis) and the project's corpus row, so the daily question knows where the book is. **No count anywhere**, home card included — the rows are the progress.
  - **Every take is a thread you can pull, and every fact is checked** (Nov 2026, owner: "go bigger"). **Go further** (`mull-thread.ts`, `resource=spark-further`, button on the card; after a spoken answer it reads "go further from what you said" and the answer steers it) writes the next step from up to `THREAD_MEMORY` (6) steps before it: one new true thing from the world, a sharper open end, back to their own words every few steps. Measured on the real corpus: dazzle zebras → horseflies and polarised light → striped cows in Japan; the looping side-quests book → Hofstadter's strange loops → Escher's *Print Gallery* blank → Lenstra's Droste fill. A step is a new `sparks` row (`subject_kind = 'thread'`, `subject_id` = the step before; the one before is marked answered); 7–18s a press. **Faster and less flat** (Nov 2026, owner: slow, and the insight was underwhelming): one draft now returns three candidates, each checked in parallel and the first that's true wins, so a failed fact no longer costs a second draft and check; and the draft is told not to answer the question the line before asked (a thread from a "how many words before you'd notice" take came back as the flat "Readers miss word changes during an eye movement" — the answer, as trivia) but to open a door next to it with a named, concrete case. **Fact check** (`fact-check.ts`): every outside fact, nightly and in a thread, gets one search-grounded Flash call; only `true` ships, `false`/`unsure` drop the take (in a thread, one retry with a different fact). It judged 7 of 7 test claims right, including two the drafter invented (Lec "wrote one-liners to survive a labour camp"; the Homeostat "achieved AI"). Most failures were overstatement, not invention ("made it impossible" for "made it harder") — telling the drafter to write like an encyclopedia took the pass rate from 1 of 7 to 9 of 9. A true fact's page, once loaded and read (`checkPage` from outside-find.ts), rides in `sparks.sources` as `{kind: 'link', title, url}` and shows as "read: … ↗". The candidate's `outside` field is what's checked; the gate lets its names into the take.
  - **Awe** (Dec 2026, owner: "make it truly awe inspiring"). Awe is two things together: something vast and true (deep time, huge scale, a lifetime's devotion, a real astonishing case) told concretely, AND a turn that makes their own thing look bigger or stranger. The draft is told this ("WHAT MAKES THEM STOP WALKING", first candidate of every draft must try it; the live draft's first is a real case the project is secretly about, never homework for it). The judge scores `awe` 0–10 (an invented "imagine a…" scenario caps at 4), and it counts double in `judgeRank`. Bonuses for where a take is from (crossing, trifecta, live) only apply to takes the judge would ship. **A failed fact gets one rewrite** (`fact-repair.ts`): the most awe-inspiring takes were exactly the overstated ones ("banned by federal law" in Green Bank, FFI "first recorded 1798"), so a `false` near the top is rewritten around the check's correction, re-gated for names, and re-checked; only `true` ships. A world name or number the draft forgot to copy into `outside` (Charlie Gordon) is folded into the checked claim rather than killing the take. **The live project's row is never "used recently"** (that rule had thrown out every take the live draft wrote); the echo check still stops a repeated claim. Measured on the owner's real corpus (scratch harness: read-only dump + the test's fake client + real Gemini): before, 0 of 3 runs led with anything real; with the repair, 2 of 4 led with a checked real case; then **one of the four parallel drafts became the awe hunt** (`lens: 'awe'`: every candidate a real case with `outside` filled in, no "imagine"), and 4 of 4 led with one (patient H.M. and Charlie Gordon on the book, fatal familial insomnia, Shereshevsky on the memory palace). The spotlight idea rides the first pair/seed draft. **Scenarios run on the real corpus before shipping**: nightly with no live project (Flowers for Algernon, Lucier, H.M.), a new user with one project (Facteur Cheval's 33 years of stones on his post round), a 14s live tap (thought experiments, 11–13s). **A live project shown last time gets no bonus this time** (`fetchLastShownProjectId`): with it, all four leads in a row were about the book. **Where a take is from only breaks near-ties** (`MAX_LIFT` 4, about 5 points on the card's percentage): a 58% take on the book had led over a 68% zebra fact. Re-run after: four nightly leads on the book's corpus were Charlie Gordon, dazzle ships, Keyes's diary form, and with the book rested, dazzle ships and the replaced-acquaintance idea. **A take the judge would kill gets no fact rewrite** (it had burned 14s of a 30s run). **An unchecked fact never ships**: with no time left to check, takes resting on one are held back; the tap budget is 17s (`LIVE_BUDGET_MS`) so the check fits (at 14s it was skipped or aborted on both taps). **A tap's single draft always carries one take with no outside fact** (`ownFallback`), so a failed check never leaves the button empty: 6 of 6 taps shipped, against 2 of 3 without it. **Legends fail the check** ("the soldier who never slept again"), so the draft is told to skip them; a name the draft invented but put in a sentence about the world (not "you") is folded into `outside` and web-checked rather than trusted.
  - **The map: material first, form second** (Dec 2026, owner: "feels a bit forced/random", on *"Walk past the next body of water… treat the tarmac as if you were gliding"*). The four forms (`take-form.ts`) used to rotate one a day, so the draft was told "today is a try-this" and had to find something to hang one on. Now a take has two axes: what it's **built from** (`sourceOf`, worked out from cited rows: `live` project → `the_world` fact → `long_ago` note → `two_of_yours`) and its **form**, and the draft picks the material first, then the form that fits ("THE MAP" in `draftPrompt`). No form of the day; `varyForms` only varies forms below the best one. **One parallel draft always starts from the live project** (the `live` lens and `liveTitle` were passed to the prompt but never used, and with a picture of you every draft crossed line pairs, so none aimed at the book); a take on it gets `LIVE_BONUS` (8, not stacked on `CROSSING_BONUS`), so something from elsewhere only leads when it is clearly better. **"Try this" is retired** (`DRAFT_FORMS` has no `constraint`; `formMisfits` drops any): 11 shown, 0 answered, and tied to the book it came out as homework ("cut the cleverest exposition from each scene"). Old ones still display. A form the person's taps keep saying no to is marked down (`formPenalty`), never banned. **The card says why**: "From X + “note”" under the take (`src/lib/carryFrom.ts`), the header project not repeated. `bake-explain` prints `map: live/fact > two_of_yours/idea …`.
  - **A take is now something to think about, not a verdict** (Nov 2026, owner: "just give me insightful things to think about, it doesn't always have to shoehorn finishing a project"). Two kinds, mixed: **from the world** — one idea, musing or loved line of theirs, plus ONE true, well-known fact, concept or work that opens it up, ending on an open end ("You noted zebras are like dazzle ships. Dazzle never hid ships, it distorted their heading. Do zebra stripes hide where the animal is, or where it's going?"); and **two of theirs** — two things said months apart that are secretly one idea, or argue. Tested blind on the real corpus: the owner picked 7 of 8 of these, against 2 of 8 for mirror takes and a "move for a stalled project" shape (tried and rolled back the same day: "horribly artificial"). Rules that follow: one note is enough (`MIN_EVIDENCE_ROWS` 1), but a quote found in no row now kills the whole candidate; the draft declares its `outside` fact, its names may appear in the take, and the judge's `truth` covers that fact (unsure = 3 or lower); no psychoanalysis, advice, health/family, or the obvious fact that answers the riddle (the snake's tail starts at the vent — the one pick the owner didn't take); projects are never forced in, so the crossing block and season steering are gone from the draft prompt (their ranking code still runs and rarely fires); the yes/no-question gate is gone (several picks were). Seeds are notes and list lines again. No `stake`, so no "Keep in mind" offer on these. Questions show "answer it" on the card; a claim still shows yes · no · sort of. The paragraphs below describe the earlier shapes; the corpus hygiene, sensitive filter, corrections-to-judge and claim-only echo still hold.
  - **The shown line is a take, not a question** (Oct 2026). Facts side by side in their words, then ONE committed claim under 15 words, no question mark ("I think your projects die the moment someone else could see them."). Why: a question that hides its claim ("what part of X belongs strictly to your voice?") can't be pushed back on, and the anti-explainer rule had been pushing every claim into a question's presuppositions. Said openly it can be wrong, and a wrong take is as useful as a right one ("no, it's because…" is the best thing the channel can hear). The card shows **yes · no · sort of**, then optionally why; `sparks.stance` (`20261004_spark_stance.sql`, falls back if not yet run) keeps the tap, and a bare tap saves no note but counts as answered, not missed, and is handed to the next draft (`tapLines`: "no" = that claim was wrong, don't make it again). A "no" with words is filed as a correction (`SPARK_CORRECTION_TAG`) — no follow-up call needed to hunt for it. Old question-shaped sparks (they contain `?`) still show "answer it". The model returns `take`; `readCandidates` also reads `question`, and `Candidate.question` is the field name kept for the take.
  - **Draft** — one Flash call (`low` thinking) reads the whole corpus and returns up to four candidates, each built on **at least two captures**, cited by ref (`[N12]`, `[P3]` — every corpus row gets one in `mull-corpus.ts`) with a verbatim quote per row, plus a private `noticing` and a `doubt` it has to argue against itself. The prompt names where revelations live (the same stall in two projects, survivors vs dropped, two names for one want, taste vs output, drift, the aside that fits everything, the missing piece) and teaches by six cross-evidence examples on deliberately foreign subjects (`mull-examples.ts` — never anything the real corpus could contain).
  - **Gate** (`mull.ts`, `checkCandidate`) — **honesty only**. Every quote must be in the row it cites (a wrong ref with a real quote is re-pointed; a quote found nowhere is dropped). Two distinct *captures* — a fragment and the note it was cut from are one thought. Every name, number and date in the question must be in the cited rows' full text or the facts shown about them (`evidenceText`: title, date, status, filing). A **real name the draft forgot to cite** (a friend in another note) is not thrown away: `rowNaming` finds the one row holding exactly those names and adds it to the evidence, so the judge reads it in full; a name in no note, and any number or date, is still a hard reject. Plain voice, and no feelings or motives read off a gap (`MIND_READING`, always on), nor "you value / love / want / care about / let yourself" unless that word is in their own cited notes (`readsAnInnerState`, always on — the live "I think you value conceiving projects more than executing them" died at the judge after costing a slot). Plus shape gates: no yes/no *question*, no explaining the pattern, no opening on a plan ("For X, you planned…"); a take also can't hedge its claim (`HEDGES`, last sentence only, so their own quoted "maybe" isn't blamed on us) or run past `MAX_CLAIM_WORDS` (20). The old taste regexes (`stakeSplits`, `stakeIsHollow`, `draftQuality`, `usesQuote`, one-row grounding) are **deleted** — don't recreate them; taste is the judge's job.
  - **Judge** — one Flash call (`low` thinking) reads each survivor against its FULL evidence rows and scores revelation / truth / specific / answerable (for a take: could they react at once and have something to say after), plus `overreach` (a feeling, motive or value put on them, a reason *why* nobody gave, or a plan read back as if done — always a kill; a pattern in what happened is the take's job, not overreach), with a verdict and a reason. It also sees the drafter's own `doubt`. A collision ("I think the half-bound book is her wedding present") counts as a revelation. Evidence must cross places: two notes from one project's own plan are one thought. **The judge scores, it never blocks** (owner's call, Oct 2026: there is always a set of takes to mull, they just get lower in percentage as you go, so always show the highest left). `judgePercent` (mean of the four ×10, halved for overreach) is the quiet `NN%` on the card; rank is `judgeRank` (revelation counting double, overreach −40) plus the crossing bonuses. Honesty gates (quotes, specifics, mind-reading) still drop candidates before judging. If the judge call fails, only the first honest candidate ships — never a queue of unjudged ones.
  - **The crossing — the Venn** (Oct 2026). Each person is a different overlap of things, and the middle is what only they can see. So when there's a live project, the draft is told to make its first candidate a **crossing**: something they did or said about the live project next to a note of theirs about something else, claim about the live project (`crossingBlock` in `mull-prompts.ts`, plus a foreign-subject example). `crossingDepth` (`mull.ts`, pure) decides it from the rows cited: 1 = leans on something filed under the live project AND on a voice note/fragment that isn't (a fragment and the note it was cut from are one capture) or a list item; 2 = **the trifecta** — project + a note about something else + a list item, the overlap only this person could be shown (`TRIFECTA_BONUS` 8 on top). Another project's description never counts: it's a plan, not something they said or picked. Reading is deliberately not part of it (an article only counts once voted good, and the owner saves a note of anything that sparks an idea instead). A crossing gets `CROSSING_BONUS` (12) in the ranking, so it goes first, but a much sharper take that stays inside still beats a weak one; the judge's own `crosses` flag is a second opinion on the same bonus and never makes anything ship. A crossing is filed under the live project. No judge → a crossing ships first. Nothing is hard-gated, so a quiet corpus still produces a take. `loadLiveProject` picks it the same way `loadFocus` does. `bake-explain` prints `CROSSES`/`TRIFECTA` per candidate and a `crossing: n of m (k with a note and a list item)` line. Honesty gates unchanged. **Keeping a yes**: `today` now returns `sparks.stake`; after a yes or sort of on a take filed under a project with room (under 3 lines), the receipt offers "Keep in mind: <the stake>", one tap, which adds it as one of that project's themes — the take goes from something read on a walk to something the project carries.
  - **Up to three per run**: one shown, two banked with staggered expiry, so "ask me something else" is usually instant and free. Shipped questions never share a row. `subject_id` is the first cited row, so the next run's prompt is told those refs and a candidate citing one is dropped; `echoesRecent` still catches the same question in new words.
  - **"Get more creative"** (`creative` flag, reroll only, after a strict reroll came back empty) — recent ground allowed again, shape gates off, judge bar drops to truth ≥ 6 / answerable ≥ 5. Honesty never relaxes.
  - **Flash only, never Pro** — the owner's call: Pro is too slow for a reroll someone is waiting on and several times the cost, and Flash is close to as good here. **Pressing "ask me something else" must produce something** (owner's call, Oct 2026, replacing the old ten-second ceiling): it serves the bank first, and a background `topup-bank` call restocks it behind every served take; with an empty bank it generates live inside `LIVE_BUDGET_MS` (17s, "thinking…" on the button), and a strict pass that finds nothing goes straight to the looser pass, then to a last "reach" draft aimed away from the live project at the furthest-apart pair (honesty gates unchanged) — all in the same press. **The button never says the notes are empty or that it failed to land one** (owner's call): the server keeps trying looser passes (up to ~55s), the client quietly asks once more, and if that is empty too the button just returns. The "get more creative" button is gone. No recycling of old takes, and no Flash-Lite (owner's calls). Each take carries the judge's backing as a quiet `NN%` on the card (`sparks.score`, `20261016_spark_score.sql`, falls back if not yet run; mean of revelation/truth/specific/answerable ×10). The draft's private fields are capped short (noticing < 12 words, doubt < 10, quotes 4–10, stake < 12; judge reason < 8) because output tokens at ~74/s are where the time goes — measured, input is ~1.2s for the whole corpus. The nightly bake, top-up and cron retire-and-rebake have nobody waiting and get `NIGHTLY_BUDGET_MS` (30s) and write four parallel two-take drafts: one on the live project, the rest each **seeded** with a different row picked in code (`pickSeeds`: recent note, list item, older note — never a row a recent take used), because left alone the model finds the same two or three patterns every run and half its candidates echo the last run's (measured on four production runs: ~1 of 4 survived). Seeding borrows the one thing Suggest-a-project does right, code picks the starting point. **"What you want from takes"** (Settings, `TakeBriefRow`, `resource=take-brief`, `user_settings.take_brief` from `20261017_take_brief.sql`, falls back if not yet run, 1200 chars) is the person's own words, handed to every draft as a steer on what to look for; the honesty rules and gates still apply on top. It is separate from the idea brief, which only shapes "Suggest a project". **Settings shows the real prompts, read-only** (`FullPrompt`, `resource=prompt-preview`): the idea prompt with the person's brief in its slot, and the take draft and judge prompts, each with a bracketed line standing in for their data (`previewFastIdeaPrompt`, `previewTakePrompts`), so what is editable can be read in context. `TOTAL_BUDGET_MS` (10s) is now only the default for callers that pass nothing. The draft always asks for four candidates, season or not: six timed out live (6.8s left, aborted, nothing shipped). A run that fails or times out says "That took too long. Try again." (`slow` in the reroll response), never "nothing to work with": history and corpus load in parallel, each model call gets only what's left, and a judge with under 1.2s left is skipped (first honest candidate ships alone). **Hidden thinking is where the time went**, not the corpus: the old draft ran at `medium` and took ~24s. At `low` this model does no hidden thinking at all (measured: 0 thinking tokens) — the draft reasons in the open instead (`noticing`, `doubt`). Measured on a 17k-token corpus: draft 2.6–5.2s (usually ~3.2s), judge 1.1–1.6s, plus ~2.5s of DB reads. **`minimal` is not supported on `gemini-flash-latest` — it 400s.** `bake-explain` prints input / thinking / output tokens per call.
  - **Corpus hygiene, measured on the owner's data (Nov 2026)** — the takes felt artificial mostly because of what they were built on, not how they were worded. Four fixes in `mull-corpus.ts`: (1) **one row per capture** — 74 of 78 fragments were the whole note copied, labelled with a nearest-vector "filed under" that the note's own triage agreed with 8 times; the model built crossings on "dad's heart attack, filed under Custom t-shirts". A note now stands alone, filed by `filedProjectId` (page it was said on, then triage, never a guess); only a fragment with no note of its own stays. (2) **An app-suggested project keeps its title, not its prose** (`isAppSuggested`) — "your best work happens when you just paint one small thing" was being quoted back as theirs. (3) **Old untagged spark answers** ("Spark response - …", `isElicitedAnswer`) are out of the corpus and go to the draft as corrections — the willow correction had become the evidence for the same wrong take twice more. (4) **`sensitive.ts`**: health, illness, drink and drugs never reach a take; with them in, the judge's top two takes of a run were about a parent's heart attack and drinking. Also: the take is about **something they make**, never a verdict on who they are (horoscopes); **no "only / never / always" laws** from two facts (0 of 3 "yes" taps were one, 2 of 5 "no" were); **the judge reads their corrections and "no" taps** (`judgeHistory`); **echo compares claims only** (the old whole-text motif ban was blocking "book", so the live book got no takes); **seeds start from their other projects** (`pickSeeds`), not a random note about cables. A/B on the real corpus, scored by an evaluator calibrated on the owner's 15 taps: glad-to-see 5.1 → 5.6, shown-first 6.3 → 7.0, takes on the live book 0 → 4 of 17.
  - **Exclusions unchanged**: app-authored notes (`userSaid`, and fragments filed under them), graveyarded projects and their fragments, articles without a `good` vote. **Finished projects stay in** (`isOutOfCorpus`): completing a project sets `state = 'harvested'`, which `isGraveyarded` reads as buried, so what you finished used to vanish from the takes; now only abandoned/buried ones are out. Corrections from the follow-up reach the draft as undated context, never as quotable rows. `sparks.stake` stores what they'd do differently. `sparks.sources` (`20261003_spark_sources.sql`, falls back if not yet run) holds the titles of every capture the question was built on, shown as "from A + B" under it.
  - **Diagnose from a phone**: `job=bake-explain` prints every candidate with its refs, every gate rejection by name, and every judge score with its reason. `mull-pipeline.test.ts` runs the whole thing against a fake five-table corpus with the draft and judge stubbed, and checks Pro is never called.
  > The subject/blind-spot/connector search (`mull-subjects.ts`, `orbit-pairs.ts`, `project-shapes.ts`, `CONNECTOR_FLOOR`/`CEILING`), the nine rotating spark types and their bandit (`spark-generator.ts`, `spark-types.ts`), and `forgotten.ts`/`ForgottenSlot` are all **deleted** — don't recreate them. A dormant project resurfaces the same way anything else does: when the drafter finds a real pattern in it. `today` refuses to serve legacy `forgotten` rows.
- **The outside find** (`outside-find.ts` + `outside-find-check.ts` → `find-outside`, run by hand only since Nov 2026: nothing shows or reads it) — the one way something new gets in, since everything else only recombines what's been captured (SPEC.md's "closed loop"). Kept narrow so it can't pollute: only the live project's next step, not the corpus; one find a week, **not shown anywhere right now** (it crowded the home card and `OutsideLine.tsx` was cut — the endpoint and weekly job still run); web search via Gemini's `googleSearch` tool, then the page is fetched and must be real, not a bot wall, and actually about the named thing (`pageMentions`) — otherwise nothing is shown. Stored in `outside_finds`, never as a note, never embedded. "Save to read" drops the link in the reading queue, where it counts for nothing until voted "good"; "not useful" is handed to next week's prompt. `job=find-outside` prints the candidate and why it was kept or dropped. Needs `20260923_outside_finds.sql`.
- **Drift-decay** (`drift-runner.ts` → `drift-decay`, weekly) — the silent, no-confirmation harvest: high drift + no recent capture lets a project go and releases its reusable fragments back into the pool. Never asks you to confirm a kill.
- **The mirror** (`resource=mirror`, `mirror.ts`) — monthly, the **days you touched each project**, worked out from what you left behind (an Update, a note filed under it, a line typed in its box, a session) — not minutes: nobody remembers to start and stop. Zeros shown only for the live project. No streaks, no capture counts — days touched is the only number the app ever shows. Because some work leaves no trace, there's a once-a-month correction ("did two hours on the decks last night") that adds a day.

### `ProjectIdeasHome` (READ/CROSSOVER) — deliberately kept for now, not a bug

`SPEC.md` originally called for the rebuild to **replace** `ProjectIdeasHome` — "the idea generator becomes joints and composites." That hasn't happened, and it's staying that way on purpose: `ProjectIdeasHome` is the only **on-demand** "give me a new project idea right now" surface in the app. Sparks are cron-baked once nightly — they can't be triggered on demand. Decision (Oct 2026): it stays as the one "Suggest a project" button. Don't add a second generator. It pairs two things (centre × arrival, picked in code), and the card shows them as "made from A + B" up front.

The old `resource=evolve` cron call (daily, active-projects-only, wrote to an `evolution_events` table nothing read) **has been removed** (2026) — that part of the duplication was genuinely dead weight and is gone. `ProjectIdeasHome` + `generate-project-ideas` (feeding `project_ideas`) is the one on-demand generator left, running alongside sparks deliberately, not by accident.

What `ProjectIdeasHome` does:

- **READ mode** (`mode='read'`) — the longitudinal pattern reader. Names a through-line across projects/voice notes/lists/reading, then the project that breaks or extends it. Cron-only. Auto-surfaces on confidence ≥70.
- **CROSSOVER mode** (`mode='crossover'`) — locked seed pairs, four visual sub-modes (new_idea / forgotten / reshape / extend) derived from evidence. Cooldowns: rejected centres blocked 180d, shown-not-acted-on blocked 30d.

### What's NOT in the user's mental model

- **Todos / AudioPen** — historical, unused.
- **Idea Engine emails** — not a Polymath surface. Lives inside the polymath API (`api/_lib/idea-engine-v2/`). See Cron section.
- **Context Engine sidebar** — **removed.** It was a "What connects here" panel opened from cards across the app, with six AI actions (summarize, find-gaps, suggest-next, connect-dots, chase-thread, provoke) plus an `analyze` readout.

  It invented. The only check on its output was `findVoiceViolations` — a *voice* gate, which gives the prose the house style and then passes whatever titles the model made up. With an empty corpus the context block read `(no related items found in knowledge lake)` while the prompt still ordered "Show 2-3 ways this idea echoes… Name titles directly", so at zero connections it named three articles that don't exist.

  Grounding it was possible (`session-grounding.ts` and Relay's `index/ground.ts` both do exactly this) and not worth it. Five of the six actions were "tell me something interesting about this note" — browsing enrichment with no output, the knowledge-graph mode this app isn't. The sixth, suggest-next, is already answered four times over and grounded: the answer card and the crossover generator. **The test to apply to anything like it: does it end in an output, or does it just make the note more interesting to look at?**

  `/api/connections` itself stays — it's real plumbing (sparks, suggestions, paths, links) with a dozen callers, and the `connections` table feeds `memories.ts` and embeddings maintenance.

### Project = creative goal with a defined output

Active, partly-shaped, dormant, and abandoned are different states. Long-dormant projects are explicitly **not** waste — they are eligible for reshape via the crossover generator.

**Never ask what done looks like.** Plenty of real projects are ongoing (DJing, a sketchbook habit) and have no "done"; asking makes people invent one and rewrite it forever. `metadata.end_goal` is kept when the user volunteers it (extraction picks it up, the move say-box writes it down when it's said in passing) and used to plan backwards. When it's absent, steps are planned *forwards* from what the project is. Its absence is never a gate, a warning, or an empty field on a card. See SPEC.md → "Where session shapes come from".

**Projects whose finish line repeats** (`api/_lib/project-cycles.ts`). DJing is "record a mix, record a mix, record a mix". Removing the finish line is one answer, and it was the old one — but it means you never finish *anything*, and each cycle looks like a brand-new project when the list empties. So the finish line is scoped to ONE unit instead: `metadata.end_goal` becomes "a recorded mix" and `metadata.cycle = { unit, done, history }` says it repeats. Every planner then works unchanged and works *well* — the spine plans backwards from a real finish, and the move-writer’s finish verdict asks a question with a real answer. Only the ending differs: `resource=next-cycle` files what the finished one took, counts it, and plans the next from that shape (`SpineInput.previousCycle`) rather than from nothing.
- **Not a habit tracker** — that was tried and rejected. A habit is measured in frequency (did you this week, streak, you've missed three); a cycle is measured in outputs (this is the fifth). No cadence, nothing to fall behind on. A quiet repeating project goes cold like any other and is resurfaced the same way.
- `repeat_unit` is a short singular noun, extracted only when the user volunteers that the work is like that — never asked. Most projects don't repeat, and deciding one does turns it into a treadmill.
- `project_mode` is legacy and derived: a cycle means `recurring` regardless of `end_goal` now.

**The next move — one move, written at the end of the last session** (`api/_lib/next-move.ts`, `next-move-store.ts`; SPEC.md → "Where the move comes from"). In creative work the next step comes out of the last one, so a list written up front is out of date by item two and never gets used. Each project keeps ONE move in `metadata.next_move`, rewritten at close-out (in parallel with the debrief) from the note just left — where you stopped, what's next, what's bugging you — plus what was ticked. Opening the app is then instant: the move is on the card, Go starts it. There is no session planner, no window question, no step list shown as orders.
- **Three openings**: a brand-new project may get a *fork* ("the pole, or the wires?") whose answer (kept as a `constraint` fragment) writes the first move; a going project's move comes out of the last note; a project a month away gets a way-back-in move. `resource=move` (`get` / `feedback` / `say` / `answer` / `set`) is the only route; the nightly cron fills missing or month-stale moves for the few projects most likely to be opened.
- **Rejections stick** (`metadata.move_feedback`): "too big" twice makes the writer go smaller; a turned-down move is never offered again (checked, not just asked for).
- **Tasks are a log.** A ticked move lands in `metadata.tasks` as done work with its "Done when" stripped. The old step list (`task-spine.ts` — still written at creation and for a repeating project's next cycle) is background the writer reads as "where it was heading", folded away on the project page (`NextMovePanel`). `order` and `progress_note` still hold for it (`task-order.ts`).
- **Deleted, don't recreate**: `session-shaper.ts`, `session-shapes.ts`, `session-moves.ts`, `session-closeout.ts`, `debrief-matcher.ts`, `project-milestones.ts` (the arc is checkpoints from a close-out that no longer exists), `session-prebake.ts`, `session-split.ts`, `session-topup.ts`, `session-ready.ts`, `session-briefing.ts`, `session-budget.ts`, `session-confidence.ts`, `session-gap.ts`, `finish-line.ts`, `offlinePlan.ts`, the `shape` and `replan` resources and "Plan what comes next". They built and trimmed a list; the move replaced the list.

**The arc — real progress on a project that runs longer than one spine** (`api/_lib/project-milestones.ts`, `ProjectArc.tsx`). A spine is 5-8 steps and gets replanned every time the list empties (task-spine.ts) — the right way to plan a big, open-ended project, backwards from the goal, a stretch at a time, but it left nothing behind: each replan silently starts a new list, and `completedTasks / totalTasks` (the only number ever shown) runs toward 100% as done tasks pile up in `metadata.tasks` forever, whatever fraction of the *real* goal is actually left. There is no honest percentage to compute here — the app doesn't know how many spines a project will take, and inventing one would be exactly the fabricated precision this app refuses everywhere else.

The app asks the right question at the right moment: the move-writer, when a finish line exists, also reads it against what's actually been done and says which, in one plain sentence (only a *reached* verdict is shown in the hand-off — "not yet" after every session is a nag). Each changed verdict is kept as a checkpoint (`Milestone: { n, at, reached, reason, steps }`, `metadata.milestones`) — the arc is the sequence of these, and the latest one's `reason` is the real "how close is this" signal (shown on the project page via `ProjectArc.tsx`).

Skipped entirely for a repeating project (`metadata.cycle` above) — it already gets the same idea via `cycle.history`, and recording both would double up the same checkpoint. `target_date` is the other half: an optional, ISO date, **never asked for** — same rule as `end_goal` itself — offered in the edit sheet only once a finish line exists (a deadline with nothing it's a deadline *for* is just a nag). Shown as plain day-count arithmetic ("14 days until the target date" / "3 days past it"), never a projected pace — there's rarely enough data for a real rate, and a confident-sounding wrong one is worse than none.

### The routes (Oct 2026 — one way to do each thing)

- **Open a project**: tap its card anywhere (home card, mini cards, Projects tab, search, a note's project line) → its page. The arrow on a mini card puts it on the home card instead.
- **The Projects tab and project pages** (Nov 2026 redesign): the tab is four sections in pastel cards (Making now / Build list, up next first, "waiting on" shown / Ideas as building blocks / Done + graveyard); stage pills jump between them. A project page is one pastel header (photo on top when it has one, colour sampled from it), the stage pills, then one rich space (`ProjectSpace`) holding the old Notes box (`notes_doc`), photos, links and what was made, owner's words first. Only an active project gets where-you-are, next step, Update, threads and things to tick off; ideas, the build list and done never get next-move or Update nagging.
- **Say something about it**: on its page, the + (or double-tap / hold for voice) files the note under it ("Kept on {title}" in the menu; `source_reference` `project:<id>` or `{type:'project', id}`, also offline). Anywhere else the note is free-floating and the app guesses.
- **Where you got to, or an idea for it**: **Update** (home card or project page, same sheet). Long-running → the "Keep in mind" lines re-read off the notes; one-off → the next move is rewritten. No Go screen, no timer.
- **Three shapes** (Nov 2026, `src/lib/projectShape.ts`, pure + tested): asked once when a project is made — **Quick job** (a few hours or a weekend), **Big project** (weeks or months, with an end), **Something to keep at** — stored as `metadata.shape` (with `kind` kept for older code) and switched with the pill on the page, which cycles all three. The shape decides everything: a **quick job**'s page is its description, next move and "Finished it" (no paragraph, no list); a **big project** leads with "What it is now" and its things to tick off, the home card shows the next unticked row ("up next: Chapter 2", never a count), an Update ticks rows and, once the last one is ticked, offers "Mark it done" (so does `FinishedItButton`); **something you keep at** leads with its threads and repeats (`metadata.cycle`), never "finished". Older projects with no choice are worked out from what they carry: a cycle → keep at; a list → big; threads plus a finish line (`end_goal`) → big (the novel); threads alone → keep at; otherwise quick. `projectKind` is legacy; read `projectShape`.
- **Threads** (was "Keep in mind"): every project page shows a Threads card, empty or not — say them (mic), type them, or draft from notes. Only an *ongoing* project leads with them on the home card and page; a one-off keeps its next move on top and the threads sit alongside.
- **A new project idea**: "Suggest a project" (end of the everything-else row), or + → Project to type one in.
- **A question to mull**: the nightly take on the home card; "ask me something else" serves the next-best banked one. There is no per-project "ask me about this" route on purpose — the take already leans on the live project.

### The journey (what a person does, in order)

**Day one**
1. Sign in (six-digit emailed code or Google).
2. Onboarding (`/onboarding`): one non-work project, a few lists. `startThingsMoving` makes the project live, writes its first move, bakes the first take.
3. Land on home: the take on top, the live project under it, Update.
4. Add another project: + → Project → say or type it → plan → pick *Quick job*, *Big project* or *Something to keep at* → Start.
5. Open the project page: a quick job shows its next move; a big project shows what it is now and things to tick off; something you keep at shows its threads.
6. Set threads: *Say them*, *Write them*, or *Draft from my notes* (a new project has no notes yet, so the first two are the real route).
7. Capture: + → Say it / Write it. On a project page it's kept on that project.
8. Add a list item, an article or a feed when it comes up. Reading counts only once voted good.

**Every day**
1. Open home. Read the take; tap yes / no / sort of, optionally say why; "Add as a thread" if it's worth keeping.
2. Glance at the live project: threads (ongoing) or next move (one-off).
3. Work off-app.
4. Update: say or type where you got to, or an idea for it. Threads re-read with Undo; a one-off's move is rewritten.
5. Capture anything else with + (or hold + to record at once).
6. When a project is done: *Finished it* (one-offs). When you want something new: Suggest a project.

**Now and then**
- "Ask me something else" for another take.
- Edit threads by hand; switch a project between Quick job, Big project and Something to keep at with the pill.
- Settings: season ("what matters now"), what you want from takes, the Saturday pick-up.
- Monthly: the mirror (days touched).

**Known soft spots**: nothing prompts a new ongoing project to set threads once it exists (the empty card is the only nudge); a new project has no notes, so "Draft from my notes" does nothing until it does.

### Themes, the catch-up, and the Saturday nudge (Oct 2026)

Why: the owner rarely opened the app during a creative session. On the live project (the book) they already know what to do, and the move is only rewritten at an in-app close-out they don't do — so it was stale after one session. The app's job splits by moment: **capture** any time; **weekday, live project** → glance, close, go work; **free time** → pick something back up; **want something new** → "Suggest a project". Success is hours on the mirror, not time in the app.

- **Themes** (`api/_lib/project-themes.ts`, `metadata.themes`, `ProjectThemes.tsx`). 2–3 lines shown to the user as **"Keep in mind"** (never "steering by" — jargon) — "every chapter in the new voice", true for weeks. Set by the user, or drafted from their notes (`resource=themes` `draft` — cited and grounded like a spark, never saved until they hit Save) then edited. **They follow the notes** (Oct 2026, owner's call: lines that never changed made the card look dead, "which defeats the whole point"). `refreshThemes` (`project-catchup-routes.ts`, `action=refresh`) re-reads them against the project's notes when the notes have changed (`materialSignature`, a fingerprint of the newest notes, not a date: a note said on the page is linked a moment after it is saved): kept if still backed, reworded or swapped if the notes say it has moved on, every new line cited and gated like a draft, never authored from nothing, the old lines kept as `themes_update` for a three-day "Updated from your notes · Undo" (`ThemesFollowNotes.tsx`). Opening the home card or the project page asks quietly (`useRefreshThemes`, at most every 20 minutes); a hand edit settles it. No "still right?" prompts. While the project has a session or activity in the last 14 days (`ACTIVE_WITHIN_DAYS`), the home card AND the project page show themes (with Go) in place of the move; the page is the same short shape for every project: description → **one sit-down card** (`ProjectBrief.tsx`, Nov 2026: it was four cards that each re-read the same notes, so one fact showed three times) answering *where you are* (newest of your last Update and the up-to-speed summary; app-written text like the old "Did: … Done when …" close-out log is never quoted as yours, `isOwnWords`), *still open*, *since then you said* (notes filed under the project after that point: what a walk note is for), and the move (hidden when it repeats one of your threads, `moveRepeatsAThread` in `src/lib/projectBrief.ts`), with the one Update button → Threads (editable, no button) → everything said about it, folded → Notes. `NextMovePanel.tsx` and `UpToSpeed.tsx` are deleted. The done list, done when, arc and made wall are **off the page** (the owner found more sections messy). `ProjectArc.tsx` and `MadeWall.tsx` are now unused; end goal is still edited in the edit dialog, and `MadeStrip` still works at close-out. **The main button is Update, not Go** (Oct 2026). Go was a timer around an empty screen; nobody presses start and stop, and counting minutes felt like a timesheet. **Update** (`UpdateSheet.tsx`, `api/_lib/project-update.ts`, `resource=project-update`): say or type where you got to; it is saved as a note pinned to THIS project (`source_reference: project:<id>`, which `explicit-project.ts` makes win over the model's guess — before that, a note said on a project's page was only linked by a connection that nothing reading a project's notes looked at, so it changed nothing), read inside the request, the line on the card becomes your own words (`last_closeout_text`), and the lines are re-read against it with the result shown and an Undo. **There is no Go screen and no session** (Oct 2026, owner's call: "if there's no Go screen then don't have a Go screen"): `SessionContract`, the focus shell, the timer, the close-out, the deferred close-out ask, the "stuck" move, session start/close on the server, `useSessionStore` (now `useMoveStore`, just the move), the minimum-viable-session estimate and the offline session queue are deleted — don't recreate them. **One approach for both kinds of project**: a long one (the book) is read off its "Keep in mind" lines, a one-off (a coaster) off its next move; both have the same **Update** button (`UpdateSheet`). On a one-off, an Update is read against the move (`move-say.ts`): logged as done if you did it, the next move written, and "sounds finished" offers **Mark it done** (or "Line up the next one" for a repeating project); "Finished it" is also one tap on any one-off's page. A project waiting on its first move shows it (written as the card shows) or its fork, and the same sheet answers the fork. The arrow on a small card puts that project on the home card; tapping the card opens its page. Gone quiet, the move (a way back in) returns. The spark draft sees them via `loadFocus`.
- **Bring me up to speed** (`api/_lib/up-to-speed.ts`, `UpToSpeed.tsx`, `resource=up-to-speed`). Leads the page of a project quiet 14+ days: what it is, where you got to, what was still up in the air — each line cited to a dated note, dropped if it names anything the notes don't. No next step: the move panel under it is the way back in. Cached in `metadata.up_to_speed` until a newer note lands. Reads `project-material.ts`, which gathers fragments **plus memories whose triage named the project** (most notes never pass the fragment margin), session notes and the done log.
- **Saturday pick-up** (`api/_lib/weekend-nudge.ts`, `WeekendNudgeRow.tsx`). Opt-in, off by default. One push from 10am local on Saturday naming the warmest project quiet 14–365 days — never the live one, never last week's — opening on its catch-up. Rides the 2-hourly `job=voice-reminder`. Needs `20261012_weekend_nudge.sql`; until then the toggle hides.
- **Triage no longer adds open tasks.** A note triaged `task_update` used to be appended to `metadata.tasks` as an open step, so "finished chapter four" showed as still to do. It now only bumps `last_active`; the note stays linked by `triage.project_id`.

### The season — what matters for a stretch of time (Oct 2026)

The owner says it once, out loud or typed, in Settings → "what matters now": *"Until Christmas, Going Analogue is main, Oscar's toy is second, the rest is for fun."* It's read back as a form (`SeasonRow.tsx`, `resource=season` → `season-routes.ts`; `read` matches only real project titles, `apply` saves) and the corpus aims at it (`season.ts`, pure).

- **No new table.** The main project is the live one (`state = 'live'`, same gesture as `declare-live`, so the home card, sessions and sparks already follow it). A project's `metadata.season = { role: 'main' | 'also', until, label }` says what it's doing; at most three `also` (the small finishes, below). A season is over when its date passes (with a 14-hour grace so no timezone cuts the last day short) — nothing is asked or deleted, the projects just stop being weighted. `apply` rejects a past or not-real date with a 400 (it never quietly turns it open-ended), writes new tags first and removes only stale ones, re-reads each project's metadata fresh before every write, and returns a 500 if any write fails. **`season`, `themes` and `up_to_speed` are server-owned keys** (`server-owned-metadata.ts`): the PATCH route replaces `metadata` wholesale from the client's cache, so it now keeps the database's copy of those keys and ignores the client's, which a stale device used to be able to wipe silently.
- **Takes follow it** (`mull-generator.ts`), **only once a season is actually set** (`Season.active`: the main project has an in-date tag, or others are tagged). A live project with no season is just a live project: no order, no "others", no wild one. When active, the draft is asked for a crossing for the main project, a crossing for each `also` *if a real one holds*, and a wild candidate about none of them *if one holds* — never forced. After judging, shipped takes are de-duplicated in rank order (a wild take that shares a row can't bury a better one), then `orderBySlots` (`mull.ts`) orders main → also → wild → also, and **about one run in three leads with the wild one** (`leadsWithFun`, day number, nothing stored). **The order never overrides quality**: a slot's best candidate only takes its turn if it scores within `CROSSING_BONUS` of the top one. A take's slot counts the project the draft *names* (`Candidate.project`) as well as the rows it cites, since most voice notes never attach to a project. Two `also` projects get four takes per run, not three. A take under an `also` project gets that project's id; the judge's `crosses` flag can lift only a *main* take.
- **One muted line on the home card** (`src/lib/season.ts`): "10 weeks to Christmas" — day arithmetic, never a pace or a warning.
- **Small finishes** (Oct 2026) — the `also` projects are the small things to finish before the date: *"the stencil is a few hours, the toy is a weekend but I'm waiting for the wood"*. The big one is the point; finishing a small one gives energy for it. An `also` tag may carry `size` (`hours` | `weekend`, one choice, never asked), `waiting` (what it's blocked on, in their words) and `from` (a start day). **Blocked is worked out on read** (`isBlocked`: waiting is set, or `from` is ahead), so nothing is cleared when the day arrives; "Got it" in Settings (`action=unblock`) clears the wait.
  - **A blocked project gets thinking, never doing.** The draft is told it can't be started, and `tellsToStartNow` drops a take about it whose claim or stake says make/start/cut/buy/tonight — checked, not just asked for.
  - **The Saturday push offers a small finish first** (`pickSmallFinish`, `weekend-nudge.ts`): in date, unblocked, never the live one, never last week's; a few hours (or unsized) before a weekend job, and a weekend job only with 21+ days of season left. Nothing qualifies → the usual pick-up. Opens the project page.
  - **"Finished it"** (`FinishedItButton`) on a small's page: one tap, status → completed, one quiet line. No confetti, no questions, no "what's next". It lands on the completed shelf ("What you've built").
  - **Not built, on purpose**: a count on the home card ("1 of 3" is a pressure number — hours are the only number), a second size scale, the DJ mix as a small (it's a cycle project already), a "missed" state at season end.
- Only one period at a time. A sequence of periods ("then in January the toy is main") isn't modelled yet.

### The new-project chat (`CreateProjectDialog`, `api/_lib/shaping-seeds.ts`)

Its job is to help someone find the version of an idea that only they would make — not to plan it, and not to prove it remembers their notes. The old reply read a note back ("that course gave you a good start") under a row of nearest-neighbour chips; naively fixed, it would offer what any chatbot offers (a stacking set, a rattle). Neither is original.

- **An offer must be built from things only they have**, cited like a spark: by ref, verbatim quote, checked against the row (`gateSeeded`, reuses `resolveEvidence` / `unsupportedSpecifics`). What they just said in the chat counts as one source (ref `SAID`), so chat + one real note is two things. Offers that rest on fewer, or name anything nobody said, are dropped; if nothing real fits it offers nothing and just asks.
- **Tappable replies**, not chips of notes: up to 3 offers + "None of these" on the newest turn; "Not sure yet" on the opener sends "what could I make?" and the offers come from two of their own notes. Offers already made are handed back so they aren't repeated.
- **One question allowed** about the person or moment the thing is for (the one question that changes what gets made), once. The old ban on "who is it for" stays for planning, not ideation.
- **Any failure falls back to the plain chat** (no corpus, slow model, reply naming something nobody said). Seeded path runs on turns 1–2 only; turn 3 is always ready. 9s budget.
- **Plain-chat note search** now uses everything they've said so far and keeps only the best few within 0.06 of the winner, not everything above 0.38 (an absolute floor decides nothing in this vector space).
- **The plan opens on its first step** ("Start with"), rest folded; all steps are still saved. Content clears the + button.
- Unmeasured: whether this makes people start. The test is projects created here that get a session within a week.

### Attaching a capture to a project (`api/_lib/fragments.ts`)

> The same lesson has now been learned three times in this codebase, in three places: fragment attachment (`ATTACH_MARGIN`), orbit's rival count (`ORBIT_RIVAL_MARGIN`), and orbit's band. **In this vector space an absolute threshold barely discriminates; the margin over the runner-up does.** Orbit's band was set before the geometry was ever measured — floor 0.55 against a live p10 of 0.667, so it admitted everything, and ceiling 0.88 against a p90 of 0.884, so it discarded a tenth of the real matches as restatements. Measured with centroid project vectors: p50 0.749, p99 0.928, max 0.989; margins p50 0.047, p90 0.202. Floor 0.70, ceiling 0.93, and "also near" counts a rival within 0.05 of the winner rather than anything clearing the floor — which is why every pick used to read "also near 14 others".

**An absolute similarity floor decides nothing in this vector space.** Measured on the live corpus, every note scores 0.55–0.66 against its nearest project whatever it is about (p10 0.56, p90 0.66) — so `ATTACH_SIM_THRESHOLD = 0.5` admitted 98% of everything and the winner was whichever project won by a hair. Half won by under 0.02: "cervical spine injection recovery" landed on *Painting where you tip the canvas* by a margin of **0.000**, and "nutritional profile of yellow tropical fruit" on *Create custom t-shirts for friends*.

A fragment is not a harmless guess — it dates a capture onto a project's timeline, and every shape in `corpus-time.ts` is arithmetic over those dates. Wrong evidence is worse than none.

- `chooseProject` (pure, tested against the measured numbers) requires the best project to beat the second-best by `ATTACH_MARGIN` (0.06) as well as clearing the floor. That's where the pairs stop being arguable: above it, the Aperture note → Aperture, the dream-door note → *Vivid dreams book*, the woodwork course → *Paint one wood block*, the baby's milestone → Pupils. Just below, a note on Arsenal's defensive organisation attaches to *The Geometry of Good Vibes*.
- **Most captures belong to no project, and that is a real answer.** They stay unfiled, and unfiled material is ordinary corpus text to the mull channel like everything else — no separate gatherer singles it out anymore, it's just one more row in the prompt worth a question if the model finds one there. ~7 of 52 attach, not 51.
- The classifier is a second look, not a rubber stamp. Its prompt used to assert the premise — "a thought that **connects to** their project" — so it could only pick *which kind* of connection, and an unreadable answer fell back to `reference`. Nothing in the chain could say no. It can now answer `"role": "none"`, and is told that unrelated is the common case.
- Only the runner-up can dispute the winner. A long tail of weak candidates is not evidence.

**Draining a processing backlog**: `utilities?resource=reprocess-backlog` (cron-auth, `job=reprocess-backlog`) works in 40-second slices and returns `remaining` — call until it's 0. The daily job's six-a-night is right for a trickle and wrong for a backlog.

### Reading model output (`api/_lib/schemas.ts`)

**`.optional()` means "may be absent", not "may be null" — and a model says "none" with `null`.** That one word threw away **53 of 75 memories** for eight months. `triage.project_id` was `z.string().optional()`; Gemini correctly returns `null` for a note that belongs to no project; Zod rejected the whole response; the note stayed `processed: false` with no title, no themes, no `memory_type`, no triage and — worst — **no fragment**, so it was attached to no project and invisible to every gatherer in the mull channel. The corpus was never thin because the user doesn't capture enough. Three-quarters of it was thrown away after the Gemini call, silently.

- **A note is not worth losing to punctuation.** `parseModelJson` repairs the two things models actually get wrong — a trailing comma, an unquoted property name — but only after an honest `JSON.parse` fails, so valid JSON is never touched, and it rethrows the original error rather than inventing structure it can't read. Found live during the backlog drain: one note died on `Expected double-quoted property name at position 629` and then spent retries reproducing a failure that had nothing to do with its content.
- **The model sometimes echoes the title back into the body.** `extractMetadata` is handed the current title so it can improve on it, and the rewritten body occasionally opens by quoting it: `"Prioritizing Long Term Wardrobe Comfort Investments" - I've been thinking about style...`. Eight of seventy-five notes came out of one reprocessing run like that. It matters because the body is what gets embedded **and** what the mull channel quotes as the user's own words — so a live question read *"You wrote four months ago about Prioritizing Long Term Wardrobe Comfort Investments"*, a sentence nobody has ever said. `stripEchoedTitle` removes a quoted opener followed by a separator, and only when it isn't the whole body, so a note that genuinely opens on a quotation keeps it. `orig_transcript` is never rewritten, which is what made the eight recoverable.
- Model output is read with `said()` / `saidOr()`: absent, `null`, or malformed all read as absent. Request bodies from our own client stay strict — there a wrong shape is a bug to surface, not noise to absorb.
- **A garnish must never cost the note.** `triage` is enrichment; `summary_title` and `insightful_body` are the thing being saved. A malformed triage drops the triage. A missing body still fails, or a bad call would quietly overwrite a good thought with nothing.
- Values are refused, never invented. An out-of-range `confidence` drops the triage rather than being clamped to a number nobody said.
- **A deterministic bug burns five retries as fast as five transient ones.** 42 of those rows had spent `MAX_PROCESS_ATTEMPTS` and would never have been tried again. `processMemory` now clears `process_attempts` on success, so a row that failed for a reason since fixed isn't one bad day from being buried permanently.

### App-authored notes are not captures (`api/_lib/corpus-provenance.ts`)

The mull channel's whole claim is that a date can't be faked — `corpus-time.ts` says "they have kept coming back to this since March 2023" precisely because no model could invent that. **A note the app elicited breaks it.** Answer a question about a project silent fourteen months and the answer is filed under that project, dated today: the next run reports that they *came back to it*. They didn't. The app poked them and read its own poke as evidence. The same write resets the project's silence to zero, so **nothing the channel asks about can ever be `went_quiet` again** — it burns its best material by using it.

So provenance is marked at insert (`tags: [SPARK_RESPONSE_TAG]`, which survives processing because `process-memory.ts` merges tags) and filtered at read. These are still real thoughts — embedded, searchable, readable — they just don't count as *captures* on anyone's timeline. Filtered in JS, never `.neq()`: `tags` is nullable and PostgREST drops NULL rows, which is nearly the whole corpus.

Excluded from: `loadCaptures` (one point, covering project timelines, joint members, simultaneity, `corpusSpan` and `buildActivityBaseline`), joint mining, the connector pool, `unfiled` subjects, and resurfacing. **Not new debt** — morning follow-ups and bedtime syntheses were already flowing in unmarked; a daily answer would only have multiplied an open leak.

- One question and one answer is not a recurrence, but it *looks* like one: the channel picks old material to ask about, so the answer sits maximally far in time from what it answers and sails past the span guard that stops "five fragments from one Tuesday".
- An answer is by construction the row closest in meaning to the question that produced it, so it ranks high as a connector — where `CONNECTOR_LABEL` introduces it to the draft model as *"a note they made, about something else entirely"*.
- Spark answers are processed `coreOnly`: embedded and searchable, deliberately **not** fragment-attached.

**One question back, so a wrong premise can be corrected** (`api/_lib/spark-followup.ts`, pure + unit-tested; `utilities?resource=spark-followup`). A computed fact is true and still may be out of date — "you gave up on custom t-shirts in January" is arithmetic, but whether that is still how they think about it today is only knowable from them, and there was nowhere to say it. They answer, the app asks one short thing, they reply or skip, and both their turns save as one note.

- **Only the user's turns are ever stored.** The follow-up question is scaffolding: it exists to get a second sentence and is thrown away. Saving it would put model prose into the corpus as "their own words", where the grounding gates would later check the model against itself and `loadResonance` would few-shot on it.
- **Two turns, never more.** These get answered on a walk or not at all.
- The follow-up hunts the correction first, because people correct you politely and move on — "actually I never gave up on it, it moved to the other list" is the most valuable thing the channel can hear and the easiest to miss. `NONE` when their answer already settles it; a shrug under `MIN_ANSWER_CHARS` is never followed up, and a reply that isn't a question or runs past 24 words is the model narrating and gets dropped.
- **The model names its reason before it may ask**, as data: `correction`, `next_step`, or `none`. Asked in prose it invented one — on a fully settled answer (*"Ben's. I'll print his this weekend, the design is done"*) it came back with *"Wait, you didn't give up on custom t-shirts in January?"*, disputing a premise the user had never disputed, and it did that twice after being told in plain words that none was fine. Declaring the reason is the difference between asking and hoping. The reasons are defined by example rather than by a blanket "none is normal", which over-corrected into never asking anything at all.
- **`offersAChoice` applies here too.** Two of four live follow-ups were binaries — *"is it the exact same design, or did restarting change the file?"* — with the prompt already banning them. Checked, not just asked for.
- **Nothing stands between them and a saved answer.** A failed or empty follow-up call just saves, exactly as before, and `skip` sits next to `Done` rather than hidden.

**A correction doesn't just save — it comes back.** Catching the wrong premise was the whole point of the follow-up, and until now the correction was saved and then never read again: `userSaid`/`loadCorpus` exclude every spark response from the corpus (the same fake-recency reasoning as everywhere else in this section), so the channel could ask the identical wrong-premise question a second time. `askFollowUp` now returns its `reason` (`correction` | `next_step`) alongside the question, `respond` tags a `correction` turn with `corpus-provenance.ts`'s `SPARK_CORRECTION_TAG` (kept in `APP_AUTHORED_TAGS`, so it's still never a dated capture), and `mull-generator.ts`'s `loadCorrections` hands those notes to the next draft call as plain, undated text — "don't build a new question on a premise one of these already corrected" — never as a row in `corpus.rows`, so a correction can inform a question but can never itself be quoted as if it were something freshly said. Every saved spark answer also carries `source_reference: { type: 'spark', id, title }` — the question it answered, in the one field `processMemory` never overwrites — since processing rewrites both `title` and `body` to the AI's own summary and there was otherwise no trace left of what prompted the note. Shown on the thought card and its detail view as "In answer to: …". Still governed by the rule above: only the user's own turns ever reach `body`; the question text lives in `source_reference` and the correction's undated echo in the prompt, never inside anything the grounding gates or `loadResonance` would read as their own words.

- **A tag that exists to be invisible has to actually be invisible, everywhere.** `SPARK_RESPONSE_TAG` predates `SPARK_CORRECTION_TAG` and had already been landing first in every spark answer's merged `tags` array (existing tags are spread before the AI's own extracted ones in `process-memory.ts`). `MemoryCard`'s footer pill picked `tags?.find(t => t !== 'offline-pending')` — the one exclusion it knew about — so every answered spark has been showing a raw "spark-response" pill since the feature shipped, and would now show "spark-correction" too. `src/lib/internalTags.ts`'s `NEVER_SHOWN_AS_TAG` (mirrors `APP_AUTHORED_TAGS`, plus `offline-pending`, a different kind of internal tag — sync state, not provenance) is the one list both the card and `EditMemoryDialog` read now. The edit dialog has its own version of the same leak: it loads `tags.join(', ')` straight into a plain-text field, so opening a spark answer to edit anything else and hitting save could silently drop `spark-correction` — with it goes the note's whole path into `loadCorrections`. `APP_AUTHORED_TAGS` (the provenance-only half of the list) is filtered out of that field and re-merged on save regardless of what's typed.
- **The dead `SparkSlot` in `AttentionSlot.tsx` is gone.** Its own neighboring comment already said why: "the question types moved to the answer card as the standing question." Nothing ever set `kind` to `'spark'` after that move, so it was unreachable — but it still called `respond` with bare `response_text`, no `turns`, no follow-up, no `is_correction`, no `source_reference`. Live code that can't run is a lower risk than a second, silently stale answering path a future edit could reconnect.

**A dismissal is not an answer.** `dismiss-spark` wrote `answered_at` — the same field `respond` writes — so "not interested" and "here's my answer" were one row state. Live: 36 sparks, 4 marked answered, 3 of them dismissals. One real answer, recorded as four. The draft prompt few-shots on "questions that got a real voice answer", so every dismissal was being learned from as a success. `sparks.dismissed_at` now separates them.

**Answering happens inside the request.** `respond` fired `processMemory` and returned; a Vercel function has no obligation to finish work started after the response is sent, and the UI's `.catch(() => ({}))` showed "Saved." regardless — including on a 500. An answer that changes nothing about future questions is the whole feature failing silently, twice over.

### Anti-patterns (kill on sight)

- **Forced surrealist mashups** — "willow memory totem," "dazzle-patterned commuter bike." Inputs as motifs, not as load-bearing structure.
- **Cliché tech-Twitter projects** — newsletter, podcast, course, tracker app, "directory of," digital garden, second brain, year-of-X challenge, zine that "explores" interests.
- **Admin disguised as build** — "create a file named X.json," "open settings," "research Y." A real next step uses a tool against a workpiece (cut, drill, flash, commit with named first content, drive, phone).
- **Narrative why_now** — "the April note about X means Y can finally land" asserts a causal connection that isn't real. why_now must name a specific recent acceleration that genuinely unblocks something.

### Project labels

**Labels, not containers.** Projects carry `metadata.tags: string[]` — a field that already existed and was already read by the idea generator (`gather.ts`, `seed-picker.ts`) and the resurface scorer, but had nothing writing to it. `api/_lib/project-tags.ts` fills it. A project can be both `music` and `woodwork`; that overlap is the point. `type` is legacy and is NOT a grouping axis — "creative" labels nothing when every project is creative.

- Vocabulary is **derived from what the user already has**, not a fixed enum. Existing labels are handed to the model as "strongly prefer these" so it reuses rather than minting near-synonyms. Free-text tags rot into forty singletons that group nothing.
- `normalizeTag` slugifies (lowercase, hyphenated, 2–24 chars) and drops anything that can't reduce to one. A malformed label is worse than a missing one — it becomes a filter matching exactly one project forever.
- Max 3 labels per project. Backfill is **idempotent** (skips projects that already have labels), so it's safe to re-run and safe on cron. `projects?resource=backfill-tags` POST, plus a 40-project pass in the Vercel daily cron to catch newly-created projects.

> The old review rotation (`api/_lib/project-review.ts` → `ReviewRotation` — "still mine" / "pick it up" / "park it") is fully deleted, per the execution rebuild above. Its one job worth keeping — offering a long-forgotten project back into play — now happens when the question drafter finds a real pattern in it (`forgotten.ts` is deleted); the rest (a nag to confirm a project isn't dead) is what quiet drift-decay replaced. Don't recreate `project-review.ts`, `reviewRotationOps.ts`, or their exports (`selectReviewCandidates`, `getReviewQueue`, `REVIEW_BATCH_SIZE`, `REVIEW_COOLDOWN_DAYS`) — none of them exist anymore.

**Labels drive colour** (`getTheme` in `projectTheme.ts`). Colour resolves label → legacy `type` → hashed title. A label with its own palette entry (music, art, writing…) uses it; any other label is hashed on the *label*, so every woodwork project comes out the same colour and the page reads as grouped by craft instead of as confetti. Every project card passes `metadata.tags` now.

### Identity layer

Lists + reading queue + recent highlights are framing inputs. Same project surfaces with different framing depending on what the user has been reading. *Bed by Ten* after a minimalism book reads differently than *Bed by Ten* after a film about constraint.

### Reading (the reader)

**RSS is cut** (Dec 2026): no feeds, no New reads, no `/rss`, no background feed sync, no provocation; `20261128_cut_rss.sql` (run by hand) deletes subscriptions and never-opened, unvoted `rss` rows. Reading is chosen, not delivered. **Taste** (`/lists`) holds shelves, "Saved to read" (paste a link; `savedReads.ts`), "Good", and **"Find me something to read"** (`api/_lib/read-find*.ts`, `reading?resource=read-find`, on tap only): code picks ONE seed from the owner's own material (recent note, live project, list item; sensitive notes out), the model searches the web, the page must load and be about the thing (`checkPage`), and the card says "Because you said: “…”" (the quote is written in code, never by the model). Save uses the normal save flow; "Not useful" is stored in `read_finds` (`20261128_read_finds.sql`, falls back if not run) and handed to the next prompt. **Fast by design** (Dec 2026): a bank of up to 3 ready finds (cron + a background top-up after every verdict), so a tap and "Another" are instant; a live search races 3 seeds and answers with the first that passes the page check, not the slowest, streaming NDJSON (`{"seeking":[…]}` first, so the wait shows what it's reading around in their words, then `{"find":…}`); the rest go to the bank. Seeds lead with picture-of-you lines and the live project (with its description and threads), skip errands, and the prompt sees what they voted Good; it is told to say none rather than send something loosely related. `20261202_read_finds_line_seed.sql` allows `line` seeds (stored as `note` until run). `reading.ts` runs 60s. `/reading` is the full Saved / Good / Archived list and where shared links land (`useArticleIntake`). Notes (`/memories`) is one page with Notes / Made / Your year tabs; `/made` redirects to the Made tab.

The reader is where an article earns a place in the corpus or doesn't.

**Only a verdict lets an article into the corpus** (`api/_lib/reading-corpus.ts`, unit-tested). At the end of every article there are two buttons — **"This was good"** and **"Not for me"**. That answer is `reading_queue.resonance`, and it is the whole gate:
- `good` — the article counts towards project ideas, syntheses and semantic search, and *only then* is it embedded. This is the only way in.
- `not_for_me` — excluded permanently, never embedded.
- `NULL` — undecided, and it counts for nothing. Opening it, saving it, filing it and archiving it are all things you do *before* you know what the article says.
  > **Two looser rules were tried and both were wrong.** The first let an undecided article count if it was **hand-saved** (no `rss` tag). The second added "or you opened it" (`read_at`), on the reasoning that a 198-article corpus with zero of them counting meant the rule was too strict — the buttons are at the *end* of an article, so most reads never tap one. That rule put **two articles the owner had archived without reading** into a live question, as the sources. And `read_at` was never even a record of opening: **any path that sets `status` to `'reading'` stamps it**, including the right-swipe on New reads whose own comment says the article hasn't been read. A filing gesture is not a verdict, and an intention to read is not a judgement of what the thing turned out to say. The rule is the vote, and only the vote. It is strict on purpose and the cost is real — the reading input stays empty until articles get voted on — but an article that shapes what the app says back to you should be one you finished and vouched for.

**The note comes before the verdict** (Oct 2026). Reading matters less than what it sparks: the owner's rule is to say a note about anything that prompts an idea. So the end-of-article screen leads with "Sparked something? Say it" (the existing voice note, offered for any verdict, not only good), and the two verdict buttons sit under it. The note is what the app builds on; the verdict only decides whether the article itself can be quoted.

**The verdict is asked for on the way out, not only at the bottom** (`src/lib/verdictPrompt.ts`, pure + unit-tested). The two buttons live at the END of the article and almost nobody reaches the end, so a gate that works perfectly has been guarding an input nobody ever filled: **297 articles, zero verdicts**, across the whole life of the feature. The rule is not loosened — what changed is where it can be reached from. Every exit (back, Escape, the edge swipe) routes through `leave()`, which asks once if the article has no verdict and they got at least `ENOUGH_READ_PERCENT` (25%) through it. Opening something and closing it is not an opinion about it, and skipping is a first-class choice sitting next to the two buttons: an article you have no view on is exactly what the gate is for, and nagging would only produce votes that mean nothing.

Both answers file the article, because answering IS finishing it — there is no separate archive step. `POST /api/reading?resource=resonance`; the kept ones live under the **Good** tab on `/reading`. Nullable-column trap: PostgREST `.neq()` drops `NULL` rows, so every query gating on this uses `.or('resonance.is.null,resonance.neq.not_for_me')` and lets `selectCorpusArticles` do the real filtering.

**The embedding write itself is the one choke point, not each caller.** `generateArticleEmbeddingAndConnect` (`api/reading.ts`) is called from four places — save (RSS/pre-processed), extraction-complete, the legacy analyze endpoint, and the resonance handler — and three of the four used to embed unconditionally, contradicting this section's own rule (an unread RSS headline and a rejected article both got embedded the moment they were saved, before any verdict existed, because only the resonance-handler call site checked `verdict === 'good'`). Fixed by moving the check inside the function itself: it re-reads `resonance`/`tags` fresh from the row and calls `isCorpusEligible` (`api/_lib/reading-corpus.ts`) before writing, so every call site is safe by construction and a future one doesn't need to remember to gate itself. The resonance handler also now nulls `embedding` when the verdict is `not_for_me`, since a `not_for_me` doesn't retroactively clear an embedding an ungated path already wrote — that made a rejected article a permanent, silent connector otherwise. `20260913_clear_ungated_reading_embeddings.sql` clears every embedding without a `good` verdict, so `match_reading` and its callers (`connections.ts`, `brainstorm.ts`, the mull channel) stop treating unvouched reading as corpus; an article earns its vector back the moment it is voted on. `maintainEmbeddings` writes that column directly rather than through `reading.ts`'s gated writer, so it applies the rule too — miss that and the backfill quietly re-embeds everything the gate exists to keep out. Downstream `.not('embedding', 'is', null)` queries need no resonance filter of their own now that the invariant (embedded ⟹ corpus-eligible) holds at write time.

**The gist.** Opening an article fires one Gemini call that returns three bullets saying what the piece actually claims (`api/_lib/article-gist.ts`, `POST ?resource=gist`). Cached in `metadata.gist` forever after, so a second open is free; skipped below ~220 words and recorded as skipped so it doesn't retry. Bullets that break the plain-English rules are dropped rather than shown, and fewer than two means no card at all — silence beats a hedged summary.

**Typography.** Article body is **Literata** (`--brand-font-reading`), not Playfair. Playfair is a display face: its hairlines vanish at body size on a dark screen, which is what made long reads tiring. Playfair still sets the title. Typeface / size / line spacing / column width live in a settings sheet (`ReaderSettingsSheet`) and persist per device (`src/lib/readerPrefs.ts`, pure + unit-tested) — reading preferences are set once, not per article.

**Nothing floats over the text.** `FloatingNav` (and its voice FAB) hide for the whole `/reading/:id` route, derived from the path — the reader has its own back button, edge swipe and Escape. The offline banner publishes its height as `--global-banner-h` so the reader toolbar sits below it instead of half under it. Connections are out of the reading surface entirely — the "Connected" block at the end of every article, the Connect button on the card, and `ArticleConnectionsDialog` (deleted). `ItemInsightStrip` lives on and is still used by lists.

**Extraction is a 4-tier chain** (`fetchArticle` in `api/reading.ts`) — Readability (local) → Jina Reader → Diffbot → ScraperAPI, each tried in order. Two failure modes this had to account for:
- **Bot walls posing as articles.** A challenge/interstitial page ("Just a moment…", "Vercel Security Checkpoint") can clear every tier's own length check — Readability's `charThreshold` is 0, Jina's validator only checks text length — so it gets stored as if it were the article. `api/_lib/bot-wall.ts` (unit-tested) closes this two ways: `mitigationFromHeaders` reads the header Vercel's Attack Challenge and Cloudflare's challenge action both stamp on the response (`x-vercel-mitigated` / `cf-mitigated: challenge` — authoritative, no guessing), and `detectBotWallText` pattern-matches the *extracted* text/title against known interstitial phrases as a fallback for vendors that don't stamp a header. Checked on each tier's own extracted content (Readability's `article.textContent`, Jina's validated text), never on a page's raw full-page HTML — a legitimate site's `<noscript>Enable JavaScript</noscript>` fallback would otherwise false-positive. A match throws and falls through to the next tier, same as any other extraction failure; if all four exhaust, the reader shows "Couldn't get the text for this one" with a link to the source rather than junk.
- **Link-clutter.** Jina's markdown keeps every hyperlink inline (`[text](url)`), and pages that survive Readability sometimes keep "Related stories" rows or nav rails because they live inside the same DOM subtree as the real content with no distinguishing class. Two independent fixes: Jina requests now send `X-Retain-Links: text` (keeps anchor text, drops the URL — the original is one tap away via "Open the original" regardless), and `api/_lib/link-density.ts` (unit-tested) strips DOM blocks that are mostly links rather than prose — applied inside `cleanHtml`, so it runs for every tier and every RSS path at once, not just Jina's.

### What you made (`project_outputs`, `api/_lib/made.ts` + `project-outputs.ts`, `src/components/made/`)

The mirror counts days; this keeps the things: each painting, each mix, the draft at each stage. A piece is a **photo, a recording or a link** (SoundCloud, Mixcloud, YouTube, Vimeo via oEmbed; any other page via Open Graph: title and artwork read once when saved, checked live on all four), with an optional **title, a few words (said or typed) and the day it was made**.

- **Private.** Files go to the private `made` bucket under the person's own folder, through a one-time signed upload URL, and are read through signed URLs that last an hour. Paintings and photos with other people in them don't belong behind public links. Old rows in the public `thought-images` bucket still read.
- **Dated by when it was made, not when it was added.** A JPEG's EXIF date fills the day (`exifDate`, pure + tested); a batch of photos goes on in one pick, each dated from its own photo, so seven years of paintings is one pick, not three hundred forms. Titles and words are added after, one tap each.
- **Numbered on read** ("No. 14"), oldest first by day made, never stored (`numberPieces`), so backfilling in any order numbers them right.
- **Where it shows**: on the project page (`MadeShelf`), high up for something you keep at (each painting, each mix: "add a painting" uses `metadata.cycle.unit`), under the history for the rest. `/made` (from the shelf and Settings) shows everything across projects. After an Update on the project page: "Made something? Add a photo or link of it". After "Finished it", the toast points at the shelf, and a finished project's empty shelf asks for a photo.
- **It feeds the rest**: `madeSummary` adds "Made N pieces, the latest on …" plus the newest worded ones to the project's corpus row (so takes and the picture of you see it) and to the project paragraph's material; a piece counts as a day touched on the mirror, on the day it was made.
- **Its own table, not `projects.metadata`.** The PATCH route and the offline sync queue both replace metadata wholesale from a client cache.
- Needs `20260923_project_outputs.sql` then `20261117_what_you_made.sql` (new columns, link kind, the private bucket). Until the second runs, the API says `available: false` and the shelf hides.

### Recording from outside the app (`src/lib/launchCapture.ts`)

Every note not recorded is one the app never sees, so recording is one tap from the home screen: the PWA icon's long-press shortcut (`/?capture=voice`), and on the Android build a static app shortcut plus a one-button home-screen widget (`CaptureWidget.java`), both launching `polymath://capture`. All three end in the same place — the voice recorder already running. A launch can land before sign-in finishes, so the request is held until `FloatingNav` (which owns the recorder) takes it. iOS doesn't support manifest shortcuts.

### Inputs still to add

1. **List-item / reading reaction tags** — one tap per item: "inspired me" / "felt off" / "made me want to make X." Sharpens the identity signal beyond "added to list."
2. **Post-Keep-Going capture** — after a focus session ends, prompt "what did you do? what's next?" A 30-second voice note feeds project freshness + cooldowns.

## Relay

Line-by-line collaborative stories. Started as a WhatsApp thread with Ben, moved
to Signal, now its own PWA. One person writes a line, the next person writes the
next one.

**The notification is the product.** Signal's notifications are why the thread
survived. If Relay's "your turn" push is worse than Signal's, it dies. Every
other feature is downstream of that working.

### Shape

- **Turn modes.** `rotation` is a strict queue (right for two people). `open`
  lets anyone but the last writer go (right for a group, where a strict queue
  stalls the moment someone's on holiday). Any member can **skip** a stalled
  turn — a rotation that can wedge is worse than no rotation.
- **Whose turn it is** is resolved by a database trigger in the same transaction
  as the line that changes it, never recomputed in the client. Pure helpers in
  `api/_lib/turns.ts` are unit-tested and shared with the UI.
- **Two views of the same thread.** `thread` shows who wrote what and when.
  `read` drops attribution and runs the lines together as prose — that's the
  reason to leave a chat app.
- **The exchange has to be visible without reading it.** In `thread`, turns sit
  on alternating sides with a rule and a faint wash in the writer's colour, so
  the back-and-forth reads at a glance — the thing chat apps got right and a
  flat list loses. Names are the fallback, not the signal. Line numbers stay in
  a fixed gutter regardless of indent, because the index cites them.
- **Chapters** are marked by the writer on the line that opens one. The story
  already did this in prose ("Chapter 2.", "III: When in Rome"); this makes it
  navigable.
- **No AI writes or suggests lines.** Ever. The whole point is that it's the two
  of you. Derived stats only — counts, gaps, chapters, all from the lines
  themselves. Never an invented story about what a gap "means".
- **The index** (`api/story-index.ts`) is the one place Gemini is used, and it
  reads rather than writes: people, places, and what keeps coming back, each
  pointing at the line numbers it came from. Tapping a number jumps there.
  - **Grounding is the whole design.** `api/_lib/index/ground.ts` checks every
    entry against the text: the cited line must exist, and the name must
    actually appear in one of the lines cited for it. Anything that fails is
    dropped, so an invented character can't reach the sheet. Pure and unit
    tested — never bypass it.
  - Notes are one plain sentence, and a note that slips into critic voice is
    dropped while the entry stands on its citations (`plain-english.ts`).
  - Built on demand, never automatically. Cached in `relay.story_index` with
    `up_to_position`, which is how the sheet knows it's behind.
  - `GEMINI_KEY` in Vercel. Without it everything else still works — the sheet
    just says so.
  - **Trails are counted, not generated** (`index/trails.ts`, pure + tested). The model cites a few lines per entry; the API then scans every line for the name (whole words, so "Rod" isn't found in "product"), worked out fresh on each read so it's right between rebuilds. That gives "Not seen for a while" (silent for `quietAfter` lines, 20% of the story, min 12), "last at line N" on people and places, and each recurring thing laid out by chapter.
  - **Chapters are renameable** by either writer at any time (`resource=chapter`, by line position; empty removes the break). Listed at the top of the index sheet, including an unnamed opening.
- **The book tidies, the story doesn't.** Print gets a contents page (two or more titled chapters) and a capital at the start of each paragraph (`tidyLine.ts`). Nothing else is touched; on-screen lines stay exactly as sent.
- **Sending is optimistic.** The line appears and the turn moves the moment you
  hit send; a failure pulls the placeholder back out and the composer restores
  your text, so a dropped connection never loses a line.
- **Push heals itself.** `ensurePushHealthy()` runs on sign-in: if permission is
  still granted but the subscription has gone (Safari drops them silently), it
  re-subscribes and re-saves. Settings has a test-notification button, because
  "did that actually work?" is otherwise unanswerable.
- **One nudge when a turn goes cold** (`api/cron/nudge.ts`, Vercel cron, daily).
  The only other push fires as a line is written — miss it and there is silence
  forever, which is how a thread dies. After `NUDGE_AFTER_DAYS` (3) the person
  who owes a line gets one reminder carrying the line they're following, then a
  `QUIET_PERIOD_DAYS` (4) rest. Stamped whether or not a push lands, so someone
  with notifications off isn't retried daily. The `relay.stale_turns` view
  answers "whose turn, how stale" in one place; solo stories are excluded.
- **A nudge by hand** (`api/_lib/nudge.ts`, pure + unit-tested; `stories?resource=nudge`).
  When it's someone else's turn, a "Nudge {name}" link sits under the composer
  and sends them one push. In an open story only the last writer gets it, and
  it reaches everyone else. Once per turn, then once a day if the turn sits.
  It stamps the same `last_nudge_at` as the cron, so the two never double up,
  and it respects a member's muted `notify`.
- **Nothing written is lost.** A send that fails offline is queued in this
  browser (`lib/outbox.ts`) and retried on `online`; drafts save as you type,
  per story, and you can write when it *isn't* your turn — ideas don't wait for
  permission. Your own newest line stays editable for five minutes, and only
  while it is still the newest, since editing a line someone already answered
  rewrites what they were replying to.
- **Reading.** Long silences are named where they fall (`gapLabel`, from the
  timestamps only). How far you've read lives on `story_members`, so it follows
  you between devices. Search filters and marks hits. Names the index knows get
  a dotted underline in `thread` only — `read` stays pure prose.
- **Marks, not chat.** One tap says a line landed. No push, no reply, no thread.
- **The book** (`PrintPage`, `/story/:id/print`). Title page, chapters on fresh
  sheets, indented paragraphs, a colophon with who wrote what — printed through
  the browser, so Share → Print → Save as PDF on a phone. No attribution in the
  body: it's the thing you'd hand someone.
- **Streaks and peak times**, in the So-far sheet. The streak is counted in UTC
  calendar days — a shared number both writers see the same way, rather than
  one that reads differently depending whose timezone is asking
  (`api/_lib/streaks.ts`, folded into `summarise()` so it ships with the rest
  of the stats). Peak times (`PeakTimes.tsx`) is a day × time-of-band heatmap
  read in the *viewer's own* local clock instead — a display aid, not
  something the streak or turn logic depends on, and it deliberately doesn't
  need to agree with the streak's UTC framing.
  - **The 6pm streak-loss nudge** is a genuinely different cron from the
    turn-gone-cold one: it has to fire at each writer's own local 6pm, which
    is a different UTC hour per person and per season (BST/GMT). Relay's one
    Vercel Hobby cron slot is already spent on the daily nudge, so this one is
    dispatched hourly from `.github/workflows/relay-cron.yml` — a separate
    file from the shared `cron.yml`, on purpose: that workflow hardcodes one
    `BASE` domain for every job it dispatches, and Relay deploys to a
    different domain, so folding it in would mean threading a second domain
    through code that was deliberately hardened against exactly that kind of
    fragility. `api/cron/streak-check.ts` decides per writer, per firing,
    whether it's currently their 6pm (needs `timezone` on `story_members`,
    captured from the browser via `useTimezoneSync` and never assumed) and
    whether they're actually the one who can currently write — nudging
    someone who isn't eligible yet would just be noise. Fires once per writer
    per local day (`last_streak_alert_sent_on`), and never claims a streak is
    at risk if it isn't (`current < 1` skips it entirely).

### Setup

Relay shares a Supabase project with another Aperture app — it lives in its own
`relay` schema rather than needing a free-tier slot of its own.

1. Run the migrations in `projects/relay/supabase/migrations/` in order
   (`0001_relay.sql` through `0004_streaks.sql`).
2. Supabase dashboard → **Settings → API → Exposed schemas** → add `relay`.
   PostgREST can't see the tables otherwise.
3. `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` in Vercel. Without them the app works
   but notifications are off. `CRON_SECRET` (any random string, matching
   `RELAY_CRON_SECRET` in the repo's GitHub secrets) authorises both cron
   endpoints.
4. Seed the existing story, either way round:
   - **No terminal:** paste `supabase/seed-pasco.sql` into the SQL editor after
     both writers have signed in once. Two variables at the top to edit.
   - **Terminal:** `npm run seed -- --dan=you@example.com --ben=ben@example.com`.
   Both are idempotent and both leave the turn with whoever is genuinely up.
   Every line in `scripts/pasco-story.ts` carries a real `sentAt` — transcribed
   from the original WhatsApp export and Signal screenshots, not spread evenly
   across a guessed range — so "the story so far" reflects the real gaps,
   including the five months the story sat still over a wedding. One line (7)
   is deliberately misattributed by a naive transcript read: Ben retyped it at
   Dan's request to fix a typo Dan's WhatsApp couldn't edit, and Dan's own
   "your move still, edits don't count" settles whose turn it actually was.
   If a story was seeded before `sentAt` existed, `supabase/update-pasco-timestamps.sql`
   corrects it in place, matched by line position — safe to run more than once.
   Regenerate both SQL files from the transcript with
   `npx tsx scripts/make-seed-sql.ts` — never hand-edit them.

Auth is a six-digit emailed code — no passwords, no magic link. Email
templates are **per Supabase project**, and the shared one renders
`{{ .Token }}` only (Pupils signs in the same way), so a link-based flow would
send Relay's users a code with nowhere to type it. Codes also need no redirect
allow-list, and phones offer to autofill them. Don't edit that template to add
a link — it would change Pupils' email too. Env vars: `.env.example` in the
project folder (it's force-added past the root `.gitignore`).

Both SQL files are checked against a real Postgres 16 with a Supabase-shaped
shim (auth.users, auth.uid, the three roles, supabase_realtime): migration,
seed, turn trigger, 10-writer cap, invite redemption and the RLS policies.

### iOS caveat

Web push on iPhone only works once the PWA is installed to the home screen
(Share → Add to Home Screen, iOS 16.4+). A Safari tab gets nothing, and Safari
can silently drop the subscription. `NotificationToggle` detects this and says
so rather than failing quietly.

## Commands

Each project is its own npm workspace — `cd projects/<name>` first, then:

```bash
npm run dev                  # all JS projects
npm run build                # all JS projects (run before pushing)
npm test                     # polymath, wizard-of-oz, relay (vitest)
npm test -- <pattern>        # run a single test file
npm run lint                 # polymath (eslint src/ api/), analogue (eslint .)
npm run type-check           # polymath, relay (tsc)
```

`projects/polymath/` also wraps as an Android app via Capacitor — see `build-android.sh`.

## Tech + Style

- **Frontend**: React (18 in polymath, 19 elsewhere), TypeScript (strict, no `any`), Vite
- **Backend**: Vercel serverless functions in each project's `api/`, Supabase (Postgres + RLS)
- **RLS (Polymath)**: the anon key ships in the browser, so every table needs RLS on and, if it has `user_id`, one `owner_only` policy (`TO authenticated`, `user_id = auth.uid()`); no `user_id` → no policy (server-only). Never `USING (true)`, never a "service role" policy without `TO service_role` (it means everyone). The API uses the service role and skips RLS, so every server query on user data must filter `user_id` itself. `20261113_lock_down_rls.sql` re-applies the rule to every table and prints what's open.
- **AI**: Gemini for embeddings, classification, AND synthesis in Polymath (via `@google/generative-ai`). Claude is referenced in the Idea Engine project (Python) but Polymath itself does not currently call the Anthropic SDK — don't add it without asking.
- **Naming**: PascalCase components, camelCase functions, feature-based folders, files ≤ 300 lines
- **Embeddings** (`api/_lib/gemini-embeddings.ts`, `gemini-embedding-001` at 768 dims via MRL). Three things worth knowing, all verified against the [live docs](https://ai.google.dev/gemini-api/docs/embeddings) (Sept 2026):
  - **What gets embedded matters more than the model.** An article's vector is built from `article-text.ts`'s `articleEmbeddingText` — title plus the article's real text, stripped of HTML and cut at `EMBED_CHAR_BUDGET` (8000 chars ≈ the model's 2048-token limit, which it otherwise truncates silently). It used to be `title + excerpt`, and `excerpt` is a *UI* field the ingest caps at 100 characters ("2 lines on mobile"), so every feed article's vector described a teaser. Only an article voted `good` is embedded at all (see Reading). `match_reading` was comparing questions against blurbs. One helper now, because three callers built this string separately (subject gatherer, embed-on-save, maintenance backfill) and only one of them knew.
  - **Vectors are normalized on write.** gemini-embedding-001 only returns unit-length output at its native 3072 dims; below that you must normalize yourself. Nothing was broken — every comparison here is cosine (pgvector `<=>`, and `cosineSimilarity` divides by both magnitudes), which ignores magnitude — and that is also why it needed no migration: normalized and un-normalized versions of the same vector score identically, so old and new rows stay comparable. It matters for what comes next: an inner-product (`<#>`) or L2 (`<->`) index on un-normalized vectors returns wrong neighbours and looks like "search got worse" rather than a bug. `toVector` also throws if the API returns a width other than 768, since `outputDimensionality` rides through this SDK untyped.
  - **Every corpus row gets a vector, and the coverage is counted rather than assumed.** "Everything is embedded" was unfalsifiable, and the failures it hid all present identically — a gatherer returns zero and there is no way to tell an empty corpus from an unembedded one. `maintainEmbeddings` now walks all five corpus tables in one loop (`CORPUS_TABLES`), because five copy-pasted blocks is exactly how `list_items` ended up with an `enrichment_status = 'completed'` filter none of the others had: an item whose enrichment lookup failed was invisible to every search forever, with nothing to retry it. The item itself — "Flowers for Algernon" — is the signal, and it is there from the moment it is added. **Joints are embedded too**: a joint is "something you keep saying", as much a corpus object as a note, and without a stored vector `joint-miner` re-embedded every existing joint on every run just to dedupe against them. `api/_lib/embedding-coverage.ts` (pure + unit-tested) counts MISSING / STALE / not-corpus per table, `utilities?resource=backfill-embeddings` embeds the gaps and returns the report, and `bake?explain=1` prints the same lines — so `job=backfill-embeddings` or `job=bake-explain` answers "is the corpus actually embedded?" from a phone.
  - **`embedded_at`, so a stale vector isn't invisible.** A vector built from text that has since been rewritten still returns rows and is quietly answering about text that is gone — worse than a missing one, because nothing retries it. Every write stamps when it was computed; a row whose content is newer is stale. The column arrives with a migration the deploy doesn't run, so every write that names it falls back to a write without it on `42703` — otherwise the day of the deploy is a day with no embeddings at all. Same for reading coverage: PostgREST fails the *whole* select when one named column is missing, and these columns are genuinely uneven across the five tables, so `selectCoverage` drops what a table lacks and says which.
  - **Time is not in the vector, and must not be.** Appending "March 2024" to the text before embedding makes every note from that month look alike, which is false — it drags unrelated captures together by calendar rather than by meaning. Time weights the **average** instead (`projectCentroid` in `orbit.ts`): a project's vector is the time-decayed mean of its own captures (180-day half-life, description weighted as one capture, output unit-normalised), so its position follows where the work actually went rather than where it started. That also fixes a length asymmetry — `projects.embedding` is title plus description, often twenty words, and everything it is scored against is a paragraph, so a thin description made a project everyone's nearest neighbour. `centroidDrift` reads the same data the other way: early captures against late ones, which is how far a project has quietly become something else.
  - **`batchGenerateEmbeddings` now actually batches.** It was `Promise.all(texts.map(embedContent))` — N concurrent HTTP calls, so a 40-item backfill was 40 requests against the rate limit and one 429 failed and re-fired all of them. `batchEmbedContents` is one request.
  - **One vector space, and it is the query one — measured, not chosen.** Retrieval here is asymmetric (a search against a corpus of notes), so the textbook answer is `RETRIEVAL_DOCUMENT` for stored rows and `RETRIEVAL_QUERY` for searches. That answer assumes retrieval is the only thing the vectors are for, and it is not: the same `memories.embedding` column also decides which project a capture attaches to (`fragments.ts`), which notes cluster into a joint (`joints.ts`), and where a project's centre of mass sits (`orbit.ts`) — all document-against-document and symmetric. `RETRIEVAL_DOCUMENT` is trained to make a document findable *by a query*, not to hold documents apart from each other, and on this corpus it does the opposite. The whole corpus was rebuilt both ways and measured: attach margins p50 `0.0081` → `0.0164` and p90 `0.0407` → `0.0807`. The ranking degrades with the numbers — in query space the woodwork note reaches *Paint one wood block* and the dream-door note reaches *Vivid dreams book*, two of the four pairs named above as the ones that stop being arguable, and in document space both drop out of the top six for vaguer pairs. So it is `CORPUS_TASK`, a named constant with the numbers attached, rather than a per-call parameter someone can set on one writer and quietly break the thresholds everywhere else. Passing no `taskType` at all is byte-identical to it (cosine 1.000000 against the live API), so this names what was already true. **Every measured constant in the codebase lives in this space** — `ATTACH_MARGIN`, `ORBIT_FLOOR`/`CEILING`/`RIVAL_MARGIN`, `RECURRENCE_SIM_THRESHOLD` — so changing it is a flag day for the vectors *and* a retune of everything else measured here. That is what makes it a real decision and not a tuning knob: in document space `RECURRENCE_SIM_THRESHOLD` 0.72 admitted 1551 of 2850 note pairs — over half the corpus as one recurring theme. It doesn't fail, it just quietly stops meaning anything. (`CONNECTOR_FLOOR`/`CEILING` and `RESTART_SIM` were measured in this same space and are retired along with the connector-search pipeline and `project-shapes.ts` they tuned — see the Sparks section above.)
  - **`scripts/rebuild-embeddings.ts` (`npm run embeddings:rebuild`) is the flag day itself.** Every vector, one run, ~370 rows for about a penny — because a half-migrated space still returns numbers and is just silently worse. It embeds through the same helper the app uses, so it cannot write a space the app does not read, and it skips articles without a `good` verdict like everything else does. `gemini-embedding-2` is GA (April 2026) and is **not** the upgrade it looks like: measured, it ignores `taskType` entirely (query and document come back cosine 1.000000), taking the task as a prompt instruction instead. Also latent: the ivfflat indexes are `lists = 100` on tables of 34–198 rows, far too many lists for the row count (pgvector wants ~rows/1000, and `probes` defaults to 1) — harmless while Postgres seq-scans tables this small, a silent recall collapse once it stops.

- **Two Flash tiers** (Nov 2026, measured on the live API with the same prompt): `MODELS.FLASH` = `gemini-flash-latest` (~3.5s) for anything a person waits on; `MODELS.QUALITY` = `gemini-4-hydrogen` (~11s, ~5x the price, the most precise and relevant answers) for work nobody waits on (the overnight portrait). `gemini-flash-latest` never moves to Gemini 4; Hydrogen is named explicitly. Override with `GEMINI_FLASH_MODEL` / `GEMINI_QUALITY_MODEL`. Hydrogen thinking is low/medium/**high by default**/xhigh with **no `minimal`**, so every call must pass a `thinkingLevel` (all do; `thinkingFragment` turns `minimal` into `low` for non-Lite models). Flash-Lite is unusable for creative drafting (irrelevant facts) but right for bulk classify/extract. Next: let the nightly bake use QUALITY (needs the model passed through `bakeMull`, as live rerolls share it).
- **AI model IDs**: Centralized in `api/_lib/models.ts` (+ `idea-engine-v2/models.ts`). Chat/generation models use `-latest` aliases (`gemini-flash-lite-latest`, `gemini-pro-latest`) so they auto-track Google's newest build — no version to rot on deprecation. Caveat: `-latest` can hot-swap onto preview/experimental with ~2 weeks' notice, shifting voice/cost/rate-limits — if it drifts, pin a stable ID here. **Embeddings stay pinned** (`gemini-embedding-001`): an alias swap changes the vector space and breaks every stored embedding. Verify against [live docs](https://ai.google.dev/gemini-api/docs/models) before changing.
- **AI thinking cost**: Flash-Lite is a *thinking* model — thinking tokens bill as output ($1.50/1M). Mechanical classify/extract/score calls pass a capped thinking level via `thinkingFragment()` in `api/_lib/gemini-thinking.ts`; creative synthesis stays on the model default. `GEMINI_THINKING_LEVEL` (Vercel env: `minimal`/`low`/`medium`/`high`) globally overrides every wired call — dial it up if output quality dips, down to cut cost. Keep new mechanical calls capped; never cap creative idea/prose generation. The spark channel (`mull-generator.ts`) drafts and judges on Flash at `low` (no hidden thinking on this model) inside a 10s budget — never Pro (too slow, too expensive, barely better).
- **Measured Nov 2026 on the live API (re-run with `scripts/gemini-eval.cjs`)**: (1) **Input is the bill.** A nightly take draft is ~19.5k tokens in, ~350 out: 92% of its cost is the corpus, so four parallel drafts cost ~$0.064 a night and the judge ~$0.002. (2) **Implicit caching works, but only for a prefix seen 25-30s earlier** (calls at +8s: no hit; +15s onward: 17.5k of 19.5k tokens cached at 10% price, even with a different suffix). The draft prompt already puts the corpus first, so the parallel drafts can't share it, but a top-up or reroll minutes after the bake does. Keep the corpus text byte-stable and variable parts (lens, seed, pair) last. (3) **Flash with no thinking level is slower than `low`** (4.8s vs 2.7s on a small JSON task, 9.9s at `high`); Lite's default is already close to `low`. Always pass a level on Flash/Hydrogen. The compat endpoint hides thinking tokens, so dollar figures from it are a floor. (4) **The judge must stay on Flash.** Given candidates whose notes didn't contain the claimed link, Flash, 3.8 Flash and Hydrogen all killed them; the Lite alias scored one 7/8 and shipped it. (5) Update's "was the move done" read (`move-say.ts`) agreed with Flash on 6 of 6 cases on Lite, at 0.6s vs 1.6s, so it is on Lite. (6) The nightly portrait skips its call when the notebook text and corrections hash to what the last build used (`input_hash`). (7) `generateText` does `temperature || 0.7`, so a caller's `temperature: 0` becomes 0.7; left alone because Google advises leaving Gemini 3+ at its default.
- **Ink & Pastel** (Nov 2026, replaces neon glass; `src/styles/ink-pastel.css`, loaded last, owns every token): flat hard pastels on ink navy (`--ink` #11152A, `--raised` #1A1F3C, `--edge` #343C6A; pastels `--peach` `--mint` `--lilac` `--butter` `--lime` `--sky` `--rose`). Crisp 1px edges, no glow, no blur, no gradients, no shadows. Font: Bricolage Grotesque everywhere (owner's pick, Nov 2026; variable, self-hosted in `public/fonts/bricolage-latin.woff2`; every font token and Tailwind `font-sans`/`font-display`/`font-serif` point at it); the reader keeps Literata for article body text. Nothing under 11px, uppercase labels 11px/700/0.12em, never fade text with opacity (quieter means `--brand-text-muted`), text on a pastel is always ink. Every animation stops under `prefers-reduced-motion`. Dialogs and sheets follow it too: `sheet-surface`/`dialog-surface` on `--raised`, a solid `.neon-button` for the one main action, hard pastel blocks for choices and toasts (`.on-pastel` switches text to ink), ink wells for inputs. `shoot.cjs` has `ov-*` shots that open each overlay.
- **Sampled colour** (`src/lib/pastel.ts`, `useProjectPastel`, pure + tested): a project's pastel comes from the dominant hue of its own photo (canvas, cached per URL); no photo or a grey one falls back to a pastel hashed from its label. Use the hook on any project card or header; put `.on-pastel` and the background on the panel and everything inside switches to ink text.
- **Navigation**: no tab bar. The header (`components/nav/AppHeader.tsx`) has a pill with the page name ("Today ⌄") that opens a full-screen sheet of four pastel blocks (Today `/`, Projects `/projects`, Notes `/memories`, Taste `/lists`) plus Record; Search and Settings sit top right. On a deeper page the pill is a back link to its parent (`lib/navPlaces.ts`). Record is one floating round button, bottom right (`VoiceFAB`: tap menu, double-tap or hold to record), hidden in the reader and while a sheet is open.
- **Text styles** (ink-pastel.css): `.eyebrow` (11, labels), 13 (small: links, notes), 15 (body), `.type-lead` (16 bold: the move, a thread). Chips are `.quiet-pill` (outline; `data-on` fills peach). The one lit action per card is `.neon-button` (a solid pastel button; ink on a pastel panel). The old class names are kept on purpose and now draw the flat look.
- **Card surfaces**: `.glass-card` (raised ink, 1px edge, 14px radius) is the canonical card; `.glass-card-subtle` is an outline only. Panels that carry colour use `.pastel-panel` + `.on-pastel`. No hand-rolled `rgba(255,255,255,…)` backgrounds. `.premium-card` / `.premium-glass` are legacy.
- **AI voice**: every prompt that produces user-facing prose interpolates `PLAIN_ENGLISH_RULES` from `api/_lib/plain-english.ts`. Add new banned words / cringe patterns there, not inline.

## Deploy

Push to `main` → Vercel auto-deploys. Env vars live in the Vercel dashboard, never commit them.

### The serverless-function budget

Vercel's Hobby tier caps a deployment at **12 serverless functions**, and
every `.ts` file under `projects/polymath/api/` that isn't in `_lib/` is one
of them. Polymath sat at exactly 12 — the next route added would have
failed the build.

Currently **10**: `brainstorm`, `connections`, `cron/jobs`, `idea-engine`,
`lists`, `memories`, `projects`, `push`, `reading`, `utilities`.

So a new endpoint is a **resource on an existing route**, not a new file.
`utilities.ts` is the pattern: it routes on disjoint `resource` name sets
(`EXECUTION_SESSIONS_RESOURCES` and friends) plus an `action` set for Fix
Queue, delegating to a handler in `_lib/`. Put the logic in `_lib/` and add
a name to a set. Anything under `_lib/` is free — it's bundled, not
deployed.

Count them before adding a route:
```bash
find projects/polymath/api -name '*.ts' -not -path '*/_lib/*' -not -name '*.test.ts' | wc -l
```

## Debugging checklist

1. Browser console for frontend errors.
2. Vercel function logs for API errors.
3. Confirm env vars are set in Vercel.
4. Supabase: empty results with data present usually means RLS — check the policies.

## Commits & PRs

Conventional commits. PR metadata is short.

**Commit subject**
- `type(scope): short summary`
- Single line, ≤ 70 chars, imperative mood.
- Types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`.

**Commit body (optional)**
- Blank line after subject, then why + notable decisions. Wrap ~72 chars. Bullets fine.

**PR title**
- **Single line, ≤ 70 chars** — the commit subject, nothing more.
- Never paste the commit body into the title. Never include newlines.
- One commit → PR title = that commit's subject. Multiple commits → write one new subject.

**PR body**
- 1–3 bullets on what changed and why.
- Test plan: 1–3 bullets of what to verify.
- Skip boilerplate checkboxes unless a box genuinely applies.
- Link issue with `Fixes #N` if relevant.

**Workflow**
- Develop on the branch from the session brief.
- **Never push without asking first.** Every push to a branch triggers a Vercel
  build, and the Hobby tier's account-wide deploy limit is easy to exhaust —
  once it's hit, nothing deploys for 24 hours and no amount of correct code
  can be verified. Commit freely, locally, as often as you like. Batch the
  commits and ask before pushing. `~/.claude/stop-hook-git-check.sh` asks for
  a push whenever commits are unpushed — it predates this rule and loses to it.
- **Exception: the Polymath autopilot** (owner's call, Dec 2026: "It should
  push straight to main"). The scheduled run that wakes every 4 hours may push
  its one commit straight to `main`, only after type-check, tests and build
  pass, and only for `projects/polymath/`, `NEXT_SESSION.md` and the
  Polymath sections of this file. It works on one big bet at a time, sliced
  across runs, and keeps the bet, a North Star scoreboard (projects started,
  worked on, finished) and a log in the Autopilot section of `NEXT_SESSION.md`.
- Only open a PR when explicitly asked.
- Run `npm run build` in the project folder before opening a PR.
- A PreToolUse hook (`.claude/hooks/check-pr-title.sh`) blocks PR titles that are multi-line or > 70 chars.

## Cron (`.github/workflows/cron.yml`)

One workflow dispatches every Vercel cron endpoint for Polymath and Pupils. Branches on `github.event.schedule` (the cron string that fired) — never wall-clock time, because GitHub delays scheduled runs. `BASE` is hardcoded to `https://aper-ture.vercel.app`. `workflow_dispatch` with `force=true` runs everything; **`job=<name>` runs exactly one and stops** (`bake-explain`, `bake`, `retire-and-rebake`, `reembed-articles`, `backfill-embeddings`, `find-outside`) — `force` for a single endpoint also pays for two digests, and the idea-engine generator. `hit()` prints the response body into the Actions log, so `job=bake-explain` is a full diagnosis of the mull channel from a phone: no terminal, no Vercel dashboard, no cron secret. `job=retire-and-rebake` (`resource=retire-and-rebake`, cron-authenticated twin of the user-facing `reroll-spark`) retires whatever spark is currently standing and bakes a fresh one — the only way to clear a question a code fix has already made obsolete without waiting out its four-day shelf life or tapping "ask me something else" in the app. The two callers differ by one flag and it is load-bearing: `retireAndRebake(…, force)`. Without `force` it restores the standing spark's expiry whenever no replacement can be baked, which is right for "ask me something else" (don't take away a spark the user was fine with because a reroll came up empty) and exactly wrong for the cron path, which defeats its own purpose that way. A football question baked from pre-fix logic survived a full day of correct fixes because retire-and-rebake dutifully put it back each time the echo gate — correctly comparing against that same poisoned history — rejected every fresh draft. Restoring "the one you had" only makes sense when it was a fine spark you're gambling away, never when it *was* the bug.

Every query in the mull channel (`api/_lib/mull-corpus.ts`, `api/_lib/mull-generator.ts`, `api/_lib/drift-runner.ts`) reports its own errors into the trace or console rather than letting `const { data } = await supabase…` read a rejection as an empty table — that exact bug cost a day (`memories.project_id` didn't exist) and then recurred twice more (a PostgREST embed on `memories(embedding)` that silently kept the joints table empty for months; `sparks.type` missing `'mull'` from its CHECK constraint, read by the UI as "couldn't reach the server"). `mull-corpus.ts`'s `loadCorpus` retries each of its five queries once on a transient error (Gateway Timeout, ECONNRESET, `isTransientError`) — the one query-failure class worth retrying; everything else (a bad filter, a missing column) is a real rejection and retrying it would just be slower.

> Relay has its own separate `.github/workflows/relay-cron.yml` — it hardcodes a different `BASE` (Relay's own domain), so it's deliberately not folded into this file. See the Relay section above for what it does.

| Schedule | Endpoints |
|----------|-----------|
| `0 */2 * * *` | `idea-engine?action=generate` |
| `0 8 * * *` | `utilities?resource=generate-project-ideas`, `utilities?resource=bake` (spark) |
| `0 9 * * *` | `idea-engine?action=review` then `idea-engine?action=send-digest` (sequential) |
| `0 8 * * 0` | `utilities?resource=drift-decay` (find-outside no longer fires: nothing shows it; `job=find-outside` still runs it by hand) |

> **Note:** the `idea-engine?action=*` endpoints are TypeScript, living in `projects/polymath/api/idea-engine.ts` + `api/_lib/idea-engine-v2/`, deployed as part of the polymath Vercel app — there's no separate standalone project. `idea-engine?action=generate` runs every 2 hours (was hourly, was `*/30 * * * *` before that) — cut because `action=review` only ever processes 10 pending ideas/day, so hourly generation (up to 24/day) was more than double what review could use.
>

Besides the GitHub Actions table above, Vercel's own cron (`projects/polymath/vercel.json`, Hobby-tier limit of 1 cron) fires `/api/cron/jobs?job=daily` once a day at 21:30 UTC. That single request bundles several more Gemini-calling tasks: stuck-memory reprocessing, bedtime prompts, Power Hour plan, rotting-project detection, project labelling (untagged projects only, 40/run), embedding maintenance, and (Sundays) capability extraction. It used to also re-run project evolution (same prompt/table as the 08:00 UTC `projects?resource=evolve` above) — removed, since it meant every active project got evolved twice a day.

Background sync calls (DataSynchronizer): `/api/memories?action=evolution`, `/api/projects?resource=bedtime` — these are triggered from the client on internal timers, not by cron, so they are not in the table above. Of those, only `bedtime` can call Gemini, and only if the Vercel daily cron hasn't already generated today's prompts.

## Session start

If `NEXT_SESSION.md` exists, read it. Otherwise just begin.

## What changed in the Oct 2026 simplification

- **Guide chat removed.** The project page leads with the move and a say-box (`NextMovePanel`): "I did that" logs the move (`api/_lib/move-said.ts`) and writes the next; anything else rewrites it.
- **Cold start.** Onboarding asks for one non-work project and a few lists, then `src/lib/startThingsMoving.ts` makes a project live, writes its first move and bakes the first question.
- **Post-capture** shows one routing line only. No steering card, celebration or suggestion toast.
- **Deleted:** Drawer, Timeline, Replay, Fix Queue, heat/digest/metabolism, Themes view, morphs, composites, portfolio chat, different-thing quota. Don't recreate.
- **Helpers:** `useModalOpen` (hides the floating + while a modal/focus shell is open), `citation-tags.ts` (strips `[e1]` from model prose).
