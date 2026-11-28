/**
 * Reader text in Settings: the same sheet the reader opens, so type, size,
 * line spacing and column width are set once, here or there.
 */

import { useState } from 'react'
import { ReaderSettingsSheet } from '../reading/ReaderSettingsSheet'
import { loadPrefs, savePrefs, type ReaderPrefs } from '../../lib/readerPrefs'

export function ReaderTextRow() {
  const [open, setOpen] = useState(false)
  const [prefs, setPrefs] = useState<ReaderPrefs>(() => loadPrefs())

  return (
    <>
      <button
        type="button"
        className="text-[15px] min-h-[44px] font-medium"
        style={{ color: 'rgb(var(--brand-primary-rgb))' }}
        onClick={() => setOpen(true)}
      >
        Reader type, size and spacing →
      </button>
      <ReaderSettingsSheet
        open={open}
        prefs={prefs}
        onChange={next => { setPrefs(next); savePrefs(next) }}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
