/**
 * Centralized Model Configuration
 *
 * Chat/generation models use `-latest` aliases so they auto-track Google's
 * newest build per variation — no hardcoded version to rot when a model is
 * deprecated (e.g. gemini-2.0-flash was discontinued Jun 2026, and a
 * gemini-3-pro sibling was pulled with little notice in Mar 2026).
 *
 * Deliberate tradeoff: `-latest` can hot-swap onto a stable, preview OR
 * experimental build, with ~2 weeks' email notice. A swap can shift output
 * voice, cost, thinking defaults, and rate limits. If quality or cost drifts,
 * pin a specific stable ID here (this file is the single source of truth) or
 * dial GEMINI_THINKING_LEVEL. Aliases verified against
 * https://ai.google.dev/gemini-api/docs/models (June 2026):
 *   gemini-flash-lite-latest → Flash-Lite tier (cheapest; thinking model)
 *   gemini-flash-latest      → full Flash (stays on the Flash line: it did NOT
 *                              move to Gemini 4, so the everyday tier is pinned below)
 *   gemini-pro-latest        → Pro (3.1 Pro as of Mar 2026)
 *
 * Embeddings stay PINNED: an alias swap would change the vector space and
 * break cosine similarity against every stored embedding. Never alias these.
 */

// Two-tier post-Jan 1, 2027 architecture:
//   gemini-flash-lite-latest ($0.25/$1.50) — bulk extraction, judges, utilities
//   gemini-helium            ($1.50/$7.50) — creative drafts, podcast, portrait
// Override from Vercel without a code change: GEMINI_FLASH_MODEL, GEMINI_QUALITY_MODEL.
const FLASH = process.env.GEMINI_FLASH_MODEL?.trim() || 'gemini-helium'
const QUALITY = process.env.GEMINI_QUALITY_MODEL?.trim() || 'gemini-helium'

export const MODELS = {
  FLASH,
  QUALITY,
  // Flash-Lite, latest. Thinking model — callers must give maxOutputTokens
  // enough headroom for reasoning + the answer (see generator.ts fast path).
  DEFAULT_CHAT: 'gemini-flash-lite-latest',       // bulk + default everywhere
  FLASH_CHAT: 'gemini-flash-lite-latest',         // Seam: set to 'gemini-flash-latest' for full Flash
  // Full Flash, not Lite: the spine is the plan for the whole project,
  // written once at creation/replan — worth the extra cost and thinking
  // depth "Record the vocals" not "make the album" needs.
  TASK_SPINE_CHAT: FLASH,
  // Full Flash, not Lite: this is the plan the user is looking at right
  // now, being reasoned about live -- readiness, sizing, splitting,
  // reshaping and topping up (session-ready.ts, session-split.ts,
  // session-shaper.ts's reshape, session-topup.ts) all happen here. Was
  // Lite; moved after Lite let a bundled task through as one item for an
  // hour and then couldn't reliably act on "add more" once split.
  SESSION_SHAPE_CHAT: 'gemini-flash-lite-latest',
  FLASH_LIVE: 'gemini-3.1-flash-live-preview',    // Live API audio-to-audio (onboarding); pinned — no GA -latest alias
  PRO: 'gemini-pro-latest',                       // Reserved — high-stakes reasoning, off by default
  DEFAULT_EMBEDDING: 'gemini-embedding-001',      // PINNED — aliasing would break stored vectors
  DEFAULT_EMBEDDING_DIMS: 768, // Use MRL to match existing DB vector(768) columns
} as const
