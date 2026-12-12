/** What the thread's earlier steps show: all of them when open or short,
 *  else the first, a fold, and the one just before now. */
export type TrailItem = { kind: 'step'; n: number; text: string } | { kind: 'fold'; hidden: number }

export function trailView(earlier: string[], open: boolean): TrailItem[] {
  const steps: TrailItem[] = earlier.map((text, i) => ({ kind: 'step', n: i + 1, text }))
  if (open || earlier.length <= 2) return steps
  return [steps[0], { kind: 'fold', hidden: earlier.length - 2 }, steps[steps.length - 1]]
}
