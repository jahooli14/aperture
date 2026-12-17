import type { Craft } from './craft-subject.js'
/**
 * Types for the project-ideas pipeline.
 *
 * The output is the rare moment in the app when the system "shows you a
 * thought you might not have had." Each idea is grounded in real captures
 * the user can verify, ranked, and shipped with a concrete next step so it
 * doesn't sit as abstract advice.
 */

export type EvidenceKind =
  | 'memory'
  | 'list_item'
  | 'project'
  | 'project_dormant'
  | 'reading'
  | 'highlight'
  | 'suggestion'
  | 'idea_engine'

export interface IdeaEvidence {
  kind: EvidenceKind
  source_id: string
  label: string
  date: string
  excerpt: string
}

export type CentreKind = 'project_dormant' | 'project_active' | 'memory'
export type ArrivalKind = 'memory' | 'reading' | 'highlight' | 'list_item'

/** The deterministic pick that drove a generated idea. The picker chooses it
 *  in code from structured rows; the LLM only writes the idea up. Stored on
 *  project_ideas so the next batch can enforce a cooldown. */
export interface SeedPair {
  centre_kind: CentreKind
  centre_id: string
  arrival_kind: ArrivalKind
  arrival_id: string
}

/** 'crossover' — locked-pairs / permissive / fast-path output (the default).
 *  'read'      — the longitudinal pattern reader (cron-only).
 *  'hour'      — a self-contained one-hour thing, complete start to finish.
 *                Generated on-demand only; never baked into the queue. */
export type IdeaMode = 'crossover' | 'read' | 'hour'

/** Read mode self-tags which of CLAUDE.md's four Moment shapes the
 *  pattern fired in. Lets the surface render different eyebrows /
 *  copy per shape rather than collapsing all four into one visual.
 *
 *    coalescing       — Mode 1, NEW IDEA COALESCING
 *    recent_forgotten — Mode 2a, RECENT FORGOTTEN PROJECT
 *    reshape          — Mode 2b, LONG-DORMANT RESHAPE
 *    extend           — Mode 3, EXTEND
 */
export type IdeaShape = 'coalescing' | 'recent_forgotten' | 'reshape' | 'extend'

/** What ACTUALLY happened to an idea the user built into a project. Derived
 *  read-side from the spawned project (project.metadata.from_idea === idea.id):
 *
 *    shipped  — the project reached 'completed'. The platinum outcome.
 *    worked   — active and genuinely moved since it was created (progress,
 *               completed tasks, or fresh activity). Real traction.
 *    claimed  — a project exists but hasn't moved since the user spun it up.
 *    stalled  — went dormant / abandoned, or no project was ever created.
 *
 *  Orthogonal to project_ideas.status ('built' is the tap; this is the
 *  result), so it's computed at gather time rather than stored — no write
 *  instrumentation, always current. */
export type IdeaOutcome = 'shipped' | 'worked' | 'claimed' | 'stalled'

export interface ProjectIdea {
  rank: number
  title: string
  pitch: string
  why_now: string
  next_step: string
  evidence: IdeaEvidence[]
  seed_pair?: SeedPair
  /** 'crossover' for locked-pairs / permissive output (the default).
   *  'read' for the longitudinal pattern reader — the row also carries a
   *  non-null `pattern` and the UI renders it as the hero block. */
  mode?: IdeaMode
  /** The through-line sentence for Read mode. The pattern itself, in the
   *  user's frame — "you almost-start music projects four times a year and
   *  stall at format." NULL on crossover rows. */
  pattern?: string | null
  /** Read mode only: 0–100 self-score from the model on how strongly the
   *  pattern lands. The home only auto-surfaces the prominent "there's
   *  something to show you" teaser when this is >= 70; below that, the
   *  idea sits in the queue and is reached for via the button. NULL on
   *  crossover rows (those don't gate behind a threshold). */
  confidence?: number | null
  /** Read mode only: which of the four Moment shapes this pattern lands in.
   *  NULL on crossover, permissive fallback, and template fallback rows. */
  shape?: IdeaShape | null
}

export interface StoredProjectIdea extends ProjectIdea {
  id: string
  batch_id: string
  status: 'pending' | 'saved' | 'rejected' | 'built'
  user_feedback: string | null
  generated_at: string
  acted_on_at: string | null
}

export interface GatherResult {
  /** The picture of them (portrait.ts): the lines they keep coming back to. */
  lines?: string[]
  // `embedding` is the stored pgvector for the row, used by the seed picker
  // to score centre×arrival relatedness by meaning (cosine) instead of shared
  // keywords (Jaccard). Supabase returns vectors as a JSON string; cosine and
  // parseEmbedding both accept that as well as a number[]. Null/absent when the
  // row hasn't been embedded yet — the picker falls back to token overlap.
  memories: Array<{ id: string; title: string | null; body: string; themes: string[]; memory_type: string | null; triage_category?: string | null; created_at: string; filed?: boolean; embedding?: number[] | string | null }>
  list_items: Array<{ id: string; content: string; list_type: string; list_title: string | null; status: string; created_at: string; reaction: 'sparked' | 'off' | 'make' | null; user_rating: number | null; note?: string | null; stopped_reason?: string | null; stopped_note?: string | null; return_likelihood?: 'likely' | 'maybe' | 'no' | null }>
  active_projects: Array<{ id: string; title: string; description: string | null; status: string; tags: string[]; blocker?: string | null; last_bookmark?: string | null; updated_at: string; embedding?: number[] | string | null }>
  dormant_projects: Array<{ id: string; title: string; description: string | null; status: string; blocker?: string | null; last_bookmark?: string | null; updated_at: string; embedding?: number[] | string | null }>
  reading: Array<{ id: string; title: string | null; excerpt: string | null; source: string | null; created_at: string; resonance?: 'good' | 'not_for_me' | null; themes?: string[] | null; embedding?: number[] | string | null }>
  highlights: Array<{ id: string; quote: string; article_title: string | null; created_at: string }>
  prior_suggestions: Array<{ id: string; title: string; status: string }>
  ie_ideas: Array<{ id: string; title: string; description: string; status: string; rejection_reason: string | null }>
  prior_ideas: {
    saved: Array<{ title: string; feedback: string | null }>
    rejected: Array<{ title: string; feedback: string | null }>
    /** Built ideas carry their REAL outcome, derived at gather time from the
     *  project the idea spawned (linked via project.metadata.from_idea).
     *  "built" is only the user's tap — the outcome is what actually happened
     *  to the thing. This is the signal that closes the loop: the generator
     *  should repeat the shapes that ship and back off the ones that stall.
     *  `shape` is the Read-mode sub-shape (reshape / recent_forgotten / …) so
     *  the prompt can tell when a *resurrection* specifically landed. */
    built: Array<{ title: string; feedback: string | null; outcome: IdeaOutcome | null; shape: IdeaShape | null }>
  }
  /** Seed pairs used in recent batches (within the cooldown window).
   *  Drives the picker's "don't reuse this convergence" filter. */
  recent_seed_pairs: Array<{ centre_id: string; arrival_id: string; used_at: string; status: string }>
  /** Titles from very recent (pending or superseded) batches — typically the
   *  one we just overwrote when the user clicked "try another". Fed into the
   *  prompt's do-not-repeat block so the model doesn't re-emit the title it
   *  wrote sixty seconds ago. Permissive rows show up here too even though
   *  they have no seed_pair, which closes the permissive-cooldown gap. */
  recent_titles: Array<{ title: string; used_at: string }>
  /** Centres used in the last short window (still pending or just superseded).
   *  The picker treats these as deprioritised so a back-to-back regen can't
   *  pick the same centre × a different arrival and produce a reword. */
  recent_centre_ids: string[]
  /** Project ids the fast path must NOT revive again right now. Union of:
   *  (a) the centre of any idea the user explicitly REJECTED in the last
   *  ~180 days — "not for me" means the project, not just that one title;
   *  and (b) the centre of any idea shown but not acted on in the last
   *  ~30 days — a soft cooldown so back-to-back presses rotate to a
   *  different project instead of re-pitching the same one reworded. The
   *  generator filters dormant candidates against this and relaxes only
   *  when it would otherwise have nothing to offer. */
  blocked_project_ids: string[]
  /** The last ~6 ideas (any status) with the source/well each was mined
   *  from. Feeds the "you keep mining the same vein — rotate" block so
   *  successive presses draw from genuinely different parts of the corpus
   *  instead of re-skinning the same obsession (petrol stations, glass…). */
  recently_mined: Array<{ title: string; source: string; status: string }>
  total_signal_count: number
  /** Projects they really make things in (craft-subject.ts). */
  crafts?: Craft[]
  /** Rows the last 30 ideas were built from: not a subject again. */
  used_source_ids?: string[]
  /** Projects the last two ideas were made in: that craft sits out a press. */
  recent_craft_ids?: string[]
}

export interface GenerationResult {
  ideas: ProjectIdea[]
  reason?: 'insufficient_data' | 'parse_failure' | 'only_repeats'
  attempts: number
  /** True when the ideas came from the no-LLM server-side template
   *  (synthesiseFallbackIdea), not the model. The caller persists these
   *  as 'superseded' rather than 'pending' so the queue short-circuit
   *  doesn't re-serve filler forever — the next press regenerates. */
  fallback?: boolean
}
