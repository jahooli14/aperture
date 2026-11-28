/**
 * Turns what someone said or typed about what they're making into a project
 * name. Pure. "I'm writing a novel about a lighthouse." becomes
 * "Writing a novel about a lighthouse"; their full words stay as the
 * description, so nothing they said is lost.
 */

const OPENERS = [
  /^(?:(?:so|um|uh|well|okay|ok)[,\s]+)+/i,
  /^i(?:'|’)?m (?:currently |really )?(?:trying to |thinking (?:of|about) |going to |working on |planning to )?/i,
  /^i am (?:currently |really )?(?:trying to |thinking (?:of|about) |going to |working on |planning to )?/i,
  /^i(?:'|’)?ve been (?:meaning to |wanting to |trying to )?/i,
  /^i (?:really )?(?:want|wanna|would like|'d like|need|hope|plan) to /i,
  /^i(?:'|’)d like to /i,
]

const MAX_TITLE = 60

export function titleFromWords(words: string): string {
  let t = words.replace(/\s+/g, ' ').trim()
  // First sentence only.
  const end = t.search(/[.!?](\s|$)/)
  if (end > 0) t = t.slice(0, end)
  for (let i = 0; i < 3; i++) {
    const before = t
    for (const re of OPENERS) t = t.replace(re, '')
    if (t === before) break
  }
  t = t.replace(/[.!?,;:\s]+$/, '').trim()
  if (!t) return words.trim().slice(0, MAX_TITLE)
  if (t.length > MAX_TITLE) {
    const cut = t.slice(0, MAX_TITLE)
    const space = cut.lastIndexOf(' ')
    t = (space > 20 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')
  }
  return t.charAt(0).toUpperCase() + t.slice(1)
}
