/**
 * Seed, then question. A thought experiment or an exercise is written as a
 * set-up followed by one last sentence that is the question or the
 * instruction. This splits them so the set-up can be read first. A fact or
 * an idea, or anything with one sentence, has no split. Pure.
 */

import { splitSentences } from './takeText'

export function splitSeed(text: string, form: string | null | undefined): { seed: string; question: string | null } {
  const whole = text.trim()
  if (form !== 'thought_experiment' && form !== 'constraint') return { seed: whole, question: null }
  const parts = splitSentences(whole)
  if (parts.length < 2) return { seed: whole, question: null }
  return { seed: parts.slice(0, -1).join(' '), question: parts[parts.length - 1] }
}
