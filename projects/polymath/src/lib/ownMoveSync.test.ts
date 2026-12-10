import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { OWN_MOVE_FROM } from './ownMove'

// move-say.ts keeps its own copy (the API never imports src at runtime).
describe('own-move list in the API', () => {
  it('matches src/lib/ownMove.ts', () => {
    const api = readFileSync(resolve(process.cwd(), 'api/_lib/move-say.ts'), 'utf8')
    const copy = api.match(/SHOWN_FROM = new Set\(\[([^\]]*)\]\)/)?.[1].match(/'([a-z]+)'/g)?.map(x => x.slice(1, -1))
    expect(copy).toEqual([...OWN_MOVE_FROM])
  })
})

describe('said-word test in the API', () => {
  it('uses the same stop words as src/lib/ownMove.ts', () => {
    const pick = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
      .match(/const STOP = new Set\(\[([^\]]*)\]\)/)?.[1]
    expect(pick('api/_lib/move-from-said.ts')).toEqual(pick('src/lib/ownMove.ts'))
  })
})
