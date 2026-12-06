# Next session

## Latest pushed changes (2026-12-06 — Gemini session)
- **North Star build (Pull the thread everywhere + Fold-into-Idea + Ship of Theseus + Honest Pace):**
  - **Pull the thread + Walk episode on ANY Idea or Project (`api/_lib/mull-thread.ts`, `api/utilities.ts`, `src/components/projects/PullThreadCard.tsx`, `ProjectDetailPage.tsx`):** Added `GET`/`POST utilities?resource=spark-further` with `project_id` (`getLatestProjectThread` / `startProjectThread`) so any nascent Idea or active/build Project gets a Warm Paper Risograph butter `PullThreadCard` that cross-pollinates with your other projects/tastes, supports `Go further`, `<WalkEpisode />` (3-min voice episode), and `Keep on this idea`.
  - **Fold Home threads into Ideas (`StandingQuestion.tsx`):** One-tap `Fold into an idea` inside `More ▾` (and surfaced up front once you pull a thread or reply) lets you fold a walk breakthrough straight into Going Analogue, DJing, any nascent idea, or `+ New idea`.
  - **Ship of Theseus evolution (`WhatItIs.tsx`):** When a project or idea's synthesized summary has evolved past its original seed (`project.description`), a subtle `How it started ▾` toggle reveals the original line (`STARTED AS`). Also rendered on Idea pages when a summary exists.
  - **Honest Pace / Friction (`src/lib/projectRhythm.ts`, `ProjectDetailPage.tsx`, `TodaysAnswerCard.tsx`, `FinishNextCard.tsx`, `finishNext.ts`):** Added `Pace:` selector (`Dip in · 20m` | `Needs setup · 1h+` | `Slow burn`) with smart defaults. `slow_burn` projects (e.g. Scenic petrol stations, waiting on wood) are never nagged for dormancy or offered as "finish next"; `timebox` projects (DJing, abstract painting) show `1h+ · setup` and an honest setup-window prompt instead of pretending 20 mins works for setting up a canvas.
- **North Star documented (`CLAUDE.md`, `projects/polymath/WHY.md`):** Theseus follows Inception's premise that an idea is the most sacred thing — capture effortlessly (nothing wasted), pull the thread through the maze of an idea, and evolve nascent ideas into something concrete.
- **Full UX consolidation (all 4 rooms + 20-min loop):**
  - **Home (`HomePage.tsx`, `StandingQuestion.tsx`, `ThoughtOfTheDay.tsx`, `TodaysAnswerCard.tsx`, `FinishNextCard.tsx`):** `ThoughtOfTheDay` is now editable inline (`Edit` in footer); `StandingQuestion` keeps `go further`, `say something`, and `Make a walk episode` up front and tucks `something else` + `CarryExtras` under `More ▾` (auto-open when carrying); `TodaysAnswerCard` and `FinishNextCard` now share one Making area with a `{Project} | Small finish` toggle (live project on weekdays, Small finish on weekends); `SpotlightCard` ("This week's idea") moved to `Projects → Ideas` above `ProjectIdeasHome`.
  - **20-min book loop (`UpdateSheet.tsx`):** When `metadata.daily_slot.enabled` is true, saving an Update shows *"Tomorrow's {HH:MM} push will start with: …"*.
  - **Unified *Your year* (`YourYearView.tsx`, `WhatItKnowsPage.tsx`):** Merged `YearLedger` (52-week days-worked heatmap + project days) and the Portrait ("How you've changed" + "What you keep coming back to") directly into `Notes → Your year`; `/you` now redirects to `/memories?tab=year`.
  - **Taste + Reading (`ListsPage.tsx`):** Added `Shelves | Reading` segmented toggle at top of Taste (with `Saved | Good | Archived` + `PasteLink` + `FindToRead` under `Reading`); removed duplicate reading blocks from `Shelves`.
  - **Clean Settings (`SettingsPage.tsx`):** Removed `/you` link, moved everyday controls (`This season`, nudges, appearance, text size) to the top, and collapsed Take brief / Idea brief / prompt previews into one `Tune how it writes` disclosure.
- **Earlier today (practice vs output, Ideas, 30-min re-entry & −7,493 lines dead-code cleanup):** ongoing projects show **Practising** + **Finished mix / Finished piece**; **Suggest a project** in Projects → Ideas with zero-pressure **keep as idea**; reconnected `<CarryExtras />`; routed Snap & Talk through `FloatingNav`; fixed `/search?q=`, Monthly Postcard `updated_at`, and Portrait `shifts` cache guard; deleted 31 unused files.

**Ask (2026-12-06):** turn on **Saturday pick-up** (now one tap: "Yes, Saturdays" under the finish card on Home, or Settings). From this Saturday it pushes one thing to finish with its move (on your data: "Zebra Crossing — Stripes: Practice the first transition from your mix 8 outline."). It's the only way the finish pick reaches you when the app isn't open, and it's off (no rows in `weekend_nudge_settings`).

**Owner's priorities (told 2026-12-05):** Going Analogue is the long-term one; the next thing is the 8th DJ mix (Zebra Crossing — Stripes); then the wooden duck for Oscar once the wood arrives. Anything the autopilot picks should follow this.

### Big bet: finish small things (started 2026-12-05)

**Why.** The live project (Going Analogue) is months from done. Nothing has been finished since 7 Sept (the seventh Zebra Crossing mix); three more were marked done on 28 Nov but were last touched in May. Nineteen projects sit on the build list with nothing filed against them in 30 days. The app's effort has gone into takes (things to think about), and the season's "small finishes" only work once a season is set, which it never has been. A finished small thing every week or two is the cheapest way to more finished things, and it gives energy back to the book.

**How we'll know.** Build-list projects (or list rows like one t-shirt) finished per 30 days. Baseline: 0. Target: 3+ in the 30 days after the card ships. Second number: build-list projects with a note or Update in 30 days (baseline 0 of 19).

**Slices**
1. ✅ `FinishNextCard` on Home: one finishable thing picked in code (`src/lib/finishNext.ts`), Making now first; next step or next row; "Finished it" / "Did it" / "Not this one". (2026-12-05, on main)
1b. ✅ A piece is a finish. Stripes (mix 8) is the card's pick but "Did it" only logged steps, so recording mix 8 could never count. The card now says "up next: Mix 8" and offers "Made mix 8" (add the link, it's on the shelf, the move moves to mix 9). Scoreboard counts pieces made. (2026-12-06)
2. ✅ Aim the move at the finish: `aim: 'finish'` writes the stretch that ends it in a sitting. Run on 10 real build-list projects: before "Squeeze out deep red, orange and blue onto your palette", after "Paint Mike's piece in deep red, orange and blue in one sitting"; coaster "Pour the paint onto the coaster with the stencil" (was "sketch the insignia"). 9 of 10 passed the gates; QR code's ("Set up the GoPro and record…") trips the admin gate on "set up", so the card keeps its finish line. (2026-12-06)
3. ✅ Saturday push offers one thing to finish, with its move, when no season is set (`weekend-finish.ts`). Only fires once the owner turns the toggle on (ask at top). (2026-12-06 eve)
4. ✅ Record finishes properly: `metadata.finished_at`, stamped on the way into completed (PATCH + stage route), dropped on reopen, server-owned. (2026-12-05 late) Scoreboard: count `metadata->>'finished_at'` in the last 30 days.
6. ✅ Finish moves written overnight (`finish-moves.ts`, daily cron): the top three quick jobs get their "finish it in a sitting" move before morning, so the card no longer waits up to 25s and the Saturday push has more than Stripes and Abstract Art to name. Dry run on real data: Painting for Mike ("Paint Mike's piece in deep red, orange and blue in one go"), Smashed glass ("Smash the pane, run the colours through the cracks, mount it in the frame"); QR code still fails the admin gate on "set up the GoPro" and keeps its finish line. (2026-12-06 night)
7. ✗ "Twenty minutes a day" push: built, then removed at the owner's word (their time is irregular; the cursor is where they start). Replaced by a looser Update ("How did it go?") and the brief above the chapter list. Don't rebuild a daily push. (2026-12-06 late)
8. ✅ Saturday pick-up offered where it matters: one line under the finish card, "One push on Saturday morning with something to finish?" → Yes, Saturdays / No thanks (once). The Settings toggle had sat off for a day with the ask unanswered. Also: "Set up the GoPro and record…" no longer fails the admin gate (`set up` + a making verb is real work), so QR code can get its finish move. (2026-12-06, 20:00)
5. Tidy the build list (on hold): the owner asked to see everything on the build list ("I've lost … petrol stations"), so moving old one-offs back to ideas risks undoing their sort. Only do it as an offer they tap, never automatically. offer to move long-dead one-offs (no touch in 6+ months) back to ideas, so the pick is from things still wanted.

### Scoreboard (read-only SQL, single user)

| | 2026-12-05 | 12-05 late | 12-06 | 12-06 pm | 12-06 eve | 12-06 night | 12-06 late | 12-06 20:00 |
|---|---|---|---|---|---|---|---|---|
| Projects on the go (active) | 22 (1 live, 2 kept at, 19 on the build list; 15 of those the picker can offer) | 22 (same) | same | same | same | same | same | same |
| Ideas (dormant) | 18 | 18 | 18 | 18 | same | same | same | same |
| Finished, last 30 days | 0 real (3 marked done 28 Nov, last touched May) | 0 | 0 | 0 | 0 | 0 | 0 | same |
| Finished, ever | 4 | 4 | 4 | 4 | 4 | 4 | same | same |
| Projects with a note/Update, last 7 / 30 days | 1 / 1 (Going Analogue) | — | — | same | same | same | same | same |
| Build-list projects with a note, last 30 days | 0 of 19 | 0 of 19 | 0 of 19 (petrol stations touched 5 Dec, no note) | 1 of 19 (a 5 Dec note triaged to petrol stations, "Graham in Bosnia", likely misfiled) | same | same | same | same |
| Notes captured, last 7 / 30 days | 2 / 7 | 3 / 8 | 3 / 8 | 3 / 8 | 3 / 8 | 4 / 9 | 4 / 9 | same |
| Takes shown / answered, last 14 days | 30 / 7 | 30 / 7 | 30 / 7 | 30 / 7 | 30 / 7 | 32 / 7 | 32 / 7 | same |
| Photos of made things (`project_outputs`) | 36 (Abstract Art 27, Stripes 7) | — | 37 | 37 | 37 | 37 | same | same |
| Pieces made, last 30 / 90 days (`project_outputs.made_on`) | — | — | 2 / 3 | 2 / 3 | 2 / 3 | 2 / 3 | 2 / 3 | same |
| Days the book had a note filed, last 7 / 30 days | — | — | — | — | — | — | 2 / 3 | same |

Queries: `projects` by `status`/`state`/`metadata->>'stage'`; notes = `memories.created_at` with `source_reference` or `triage->>'project_id'`; takes = `sparks.shown_at`/`answered_at`.

### Log (last 15)
- 2026-12-06 (20:00): Slice 8. Scoreboard flat (0 finished in 30 days, 4 notes in 7 days, Saturday pick-up still off). The push is the only way the finish pick reaches the owner off-app, so it's now offered once, in one tap, under the finish card. Fixed the admin gate rejecting "Set up the GoPro and record…" (tested). Next: 13 Dec check; if still 0 finished, rethink the bet.
- 2026-12-06 (late, owner asked): Removed the daily push. Their sessions are irregular and they start from the cursor, so the app's job is the end note: Update now asks "How did it go?" and invites loose thoughts (2 min voice), and on a big project the brief sits above the chapters. Kept the voice-reminder 500 fix.
- 2026-12-06 (late): Owner's note this morning asked for 20 minutes on the book each day before work, made low friction. Shipped "Twenty minutes a day" on the project page: a weekday push, waiting by their time, that already says where to start (on real data: the book "Open Chapter 2 and write out the high level beats.", Stripes "Practice the first transition from your mix 8 outline."). Off until they turn it on (ask at top). Also fixed the voice-reminder job returning 500 after every send (`results.tasks` was never set). Scoreboard flat; new row: days the book had a note (2 of last 7). Next: if the slot is on, check the book's days touched next week; small-finish check stays 13 Dec.
- 2026-12-06 (night): Slice 6. Finish moves are written overnight for the top three quick jobs, so the finish card is instant and the Saturday push has more to name. Ran on real data first (2 of 3 written, ~3s in parallel). Scoreboard flat: 0 finished in 30 days; one new note this morning (morning routine, filed to Going Analogue). Slice 5 put on hold: it would hide build-list projects the owner asked to see. Next: watch whether anything gets finished once Saturday pick-up is on; if still 0 by 13 Dec, rethink the bet.
- 2026-12-06 (owner asked): takes said plainly. New `plain` judge score (counts double), a code gate on invented scenes, "A thought experiment" is now "A question", and old/banked takes from before the change are no longer served. Real corpus: invented scenes now die at the judge (plain 3); leads are plain facts. A fresh take needs a bake: run `job=retire-and-rebake` after deploy, or tap "something else".
- 2026-12-06 (eve): Slice 3. With no season, the Saturday push now names one thing to finish and quotes its move (on real data: Stripes, then Abstract Art). The toggle is off, so it waits on the owner (ask at top). Scoreboard flat: no app use since 5 Dec evening. Noticed: screenshots show a cream "paper" theme and a bottom dock, while CLAUDE.md still says ink navy and no tab bar; worth reconciling. Next: slice 5 (tidy long-dead build-list one-offs).
- 2026-12-06 (pm): Slice 2. The finish card's move now finishes the thing in a sitting instead of a five-minute first step; read on 10 real projects before shipping. Scoreboard flat (0 finished in 30 days; the card still picks Stripes first). Next: slice 5 (tidy long-dead one-offs off the build list), or slice 3 once the Saturday pick-up is on.
- 2026-12-06: Slice 1b. A finished mix now counts: the finish card says "up next: Mix 8" and has "Made mix 8" (adds the piece, moves the move on). Scoreboard flat; new row for pieces made (2 in 30 days). Also fixed a duplicate import that failed lint. Next: slice 2.
- 2026-12-05 (late): Slice 4. Finishes now carry an exact `finished_at`. Scoreboard flat (0 finished in 30 days; Stripes is the card's pick). Saturday pick-up is off, so slice 3 waits. Next: slice 2 (a move sized to finish in one sitting), run on the real build list first.
- 2026-12-05 (owner asked): Making now holds several projects; On Today is the one on the home card. Making a project active no longer evicts the novel to the build list. Build list always open on the Projects tab.
- 2026-12-05 (owner asked): a piece you made can have its photo replaced ("Replace photo" in the piece sheet).
- 2026-12-05 (owner asked): search narrowed. Word matches first, meaning only when close (0.6+); "scenic" ~40 → 1. The old 0.3 floor matched all 127 rows.
- 2026-12-05 (evening, owner asked): project-page photos and notes can be edited and deleted (a stray photo on the petrol stations book couldn't be removed); search shows local matches at once, 300ms typing wait, answer no longer blocks results. Not yet: opening `/search?q=…` from a link shows no results (old bug, seen in shots).
- 2026-12-05: First run. Chose the bet (finish small things). Shipped slice 1: "Finish next" card on Home. After the owner said mix 8 is next, "Making now" ranks first and something you keep at offers its step with "Did it": on their data it now picks Stripes (mix 8), then Abstract Art, then Painting for Mike. Oscar's duck waits for the wood. Push blocked: the routine has no write access to the repo (ask at top).

Done (Oct 2026 simplification): two-sided home card, move say-box replaces Guide, onboarding→first move/question, clutter and dead pages/jobs removed. See CLAUDE.md "What changed in the Oct 2026 simplification".

## Still open
- **Security:** `memories` and `reading_queue` readable by any signed-in user on production. Check `select tablename, policyname, qual from pg_policies where tablename in ('memories','reading_queue')`; policies should be `user_id = auth.uid()`.
- Rotate the Gemini and Supabase service keys pasted in chat.
- Untested live: onboarding conversation prompts, `startThingsMoving`, `loadFocus` question bias.
- Not built: contextual "push past your first answer" follow-up; Thought of the day rotating by originality.
- Undecided: Reading tabs 6→3; settings admin buttons.
- `openVoiceCapture` is ignored while any dialog is open (FAB hidden).
- `say` is a read-modify-write on project metadata; two fast taps can double-write (the UI disables the button while sending).
- Small tap targets (~12px text buttons) on Home and the project page.
