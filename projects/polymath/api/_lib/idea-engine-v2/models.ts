/**
 * Gemini model configuration
 * Centralized model names for easy updates.
 *
 * Chat models use `-latest` aliases (auto-track newest build); embeddings stay
 * pinned to protect the dedup vector space. See api/_lib/models.ts for the
 * rationale and the -latest tradeoff.
 */

export const MODELS = {
  // Generation: Flash, not Lite (Nov 2026). Measured on the same three
  // prompts: Lite wrote plain but shallow likenesses ("mental models are like
  // metamaterials"); Flash kept the frontier (Bénard cells as clonal
  // selection, persistent homology for word senses) in the same plain voice.
  // ~12 drafts a day, so the price difference is pennies.
  GENERATE: process.env.IDEA_GENERATE_MODEL || 'gemini-flash-latest',

  // Pre-filter: Score ideas before storage
  FILTER: 'gemini-flash-lite-latest',

  // Review: Hydrogen at low thinking, not Pro (Nov 2026). Hydrogen matched
  // Pro on 4 of 5 review calls elsewhere, costs less and has no 35s tail.
  // Set IDEA_REVIEW_MODEL=gemini-pro-latest to go back.
  REVIEW: process.env.IDEA_REVIEW_MODEL || 'gemini-flash-latest',

  // Summarize: Feedback compression
  SUMMARIZE: 'gemini-flash-lite-latest',

  // Embedding: For deduplication vectors — PINNED, never alias
  EMBEDDING: 'gemini-embedding-001',
} as const;

export type ModelType = typeof MODELS[keyof typeof MODELS];
