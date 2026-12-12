import { describe, it, expect } from 'vitest'
import { factKeys, repeatsAFact } from './fact-repeat.js'

// Real takes from the owner's account (Dec 2026).
const DAZZLE_6_DEC = 'Norman Wilkinson designed naval dazzle camouflage in 1917 not to hide ships, but to throw off enemy calculations of their speed and heading. A zebra stripe doesn\'t conceal the body; it just breaks up the direction of travel.'
const DAZZLE_11_DEC = 'In 1917, Norman Wilkinson painted British ships in clashing geometric stripes not to hide them from U-boats, but to make their speed and heading impossible to calculate.'
const XRAY = 'X-rays of Kazimir Malevich\'s 1915 Black Square found two earlier, brightly colored compositions buried underneath the black paint.'
const XRAY_AGAIN = 'In 2015, X-rays of Malevich\'s 1915 Black Square found two colorful compositions buried underneath the black paint.'
const ICON_CORNER = 'In 1915, Malevich hung his Black Square high across the corner where Russian homes kept religious icons.'
const KLINT = 'Hilma af Klint left orders that her abstract canvases stay unseen until twenty years after her death.'
const KLINT_AGAIN = 'Hilma af Klint left orders that her abstract canvases stay sealed until twenty years after her death.'
const SLOUGH = 'Britain\'s Road Research Laboratory tested blue-and-yellow stripes before laying the first zebra crossing in Slough in 1951.'
const CALLAGHAN = 'Future prime minister James Callaghan visited the laboratory in 1948 and suggested calling them zebra crossings.'

describe('factKeys', () => {
  it('reads names and years, a first word only when the name runs on', () => {
    expect([...factKeys(KLINT)]).toEqual(expect.arrayContaining(['hilma', 'klint']))
    expect(factKeys(CALLAGHAN).has('future')).toBe(false)
    expect([...factKeys(DAZZLE_11_DEC)]).toEqual(expect.arrayContaining(['1917', 'norman', 'wilkinson']))
    expect(factKeys('In 1917, ships sailed.').has('in')).toBe(false)
  })
})

describe('repeatsAFact', () => {
  it('catches the same fact in new words', () => {
    expect(repeatsAFact(DAZZLE_11_DEC, [DAZZLE_6_DEC])).toBe(true)
    expect(repeatsAFact(XRAY_AGAIN, [XRAY])).toBe(true)
    expect(repeatsAFact(KLINT_AGAIN, [KLINT])).toBe(true)
  })

  it('lets a new fact about the same thing through', () => {
    expect(repeatsAFact(ICON_CORNER, [XRAY])).toBe(false)
    expect(repeatsAFact(XRAY, [ICON_CORNER])).toBe(false)
    expect(repeatsAFact(CALLAGHAN, [SLOUGH])).toBe(false)
  })

  it('never fires on a take with no names', () => {
    expect(repeatsAFact('Readers miss word changes during an eye movement.', ['Readers miss word changes during an eye movement.'])).toBe(false)
    expect(repeatsAFact(KLINT, [])).toBe(false)
  })
})
