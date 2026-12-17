/**
 * A "go further" step is checked by a second, independent call before it
 * ships, the same way the nightly takes are (fact-check.ts).
 *
 * Why: on 7 Dec the thread moved to one search-grounded call that drafts
 * and "verifies" its own fact. Asking the drafter to be sure isn't
 * checking. Re-checked on 12 Dec, 2 of the last 11 steps were false, both
 * times: "Washington's Dead Letter Office hired clerks to open mail sent to
 * dead recipients" (dead letters are undeliverable mail, not mail for the
 * dead) and "Reich built Different Trains entirely from interviews of train
 * passengers" (Holocaust survivors and a porter too). The first was shown
 * to the owner that morning.
 *
 * All candidates are checked in parallel; the first in the drafter's order
 * that comes back "true" wins. "false" and "unsure" never ship.
 */

import type { FactCheck } from './fact-check.js'

export interface StepCandidate { take: string; outside: string }

export interface CheckedStep<T extends StepCandidate = StepCandidate> {
  step: T
  link?: { title: string; url: string }
}

export interface CheckOutcome<T extends StepCandidate = StepCandidate> {
  checked: CheckedStep<T> | null
  /** One line per failed candidate, handed to the redraft. */
  failed: string[]
}

/** The claim to check: the plain fact, or the line itself when there isn't one. Pure. */
export function claimOf(c: StepCandidate): string {
  return (c.outside || c.take).trim()
}

export async function pickCheckedStep<T extends StepCandidate>(
  candidates: T[],
  check: (claim: string, timeoutMs: number) => Promise<FactCheck>,
  timeoutMs: number,
): Promise<CheckOutcome<T>> {
  const results = await Promise.all(candidates.map(c => check(claimOf(c), timeoutMs)))
  const failed: string[] = []
  for (let i = 0; i < candidates.length; i++) {
    const r = results[i]
    if (r.verdict === 'true') {
      return { checked: { step: candidates[i], ...(r.source ? { link: r.source } : {}) }, failed }
    }
    failed.push(`${candidates[i].take} (${r.verdict}${r.why ? `: ${r.why}` : ''})`)
  }
  return { checked: null, failed }
}
