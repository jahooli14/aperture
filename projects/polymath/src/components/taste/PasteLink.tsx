/** "Paste a link to read later": one field, one Save. */

import { useState } from 'react'
import { Link as LinkIcon, Loader2 } from 'lucide-react'

interface Props {
  onSave: (url: string) => Promise<boolean>
  saving: boolean
}

export function PasteLink({ onSave, saving }: Props) {
  const [url, setUrl] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = url.trim()
    if (!trimmed || saving) return
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    if (await onSave(normalized)) setUrl('')
  }
  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <label className="flex items-center gap-3 flex-1 min-w-0 rounded-2xl px-4 min-h-[52px]" style={{ border: '1px solid var(--edge)' }}>
        <LinkIcon className="h-5 w-5 flex-shrink-0" style={{ color: 'var(--brand-text-muted)' }} aria-hidden />
        <input
          type="text"
          inputMode="url"
          value={url}
          onChange={e => setUrl(e.target.value)}
          placeholder="Paste a link to read later"
          aria-label="Link to read later"
          autoComplete="off"
          className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[15px]"
          style={{ color: 'var(--txt)' }}
        />
      </label>
      {(url.trim() || saving) && (
        <button type="submit" disabled={saving} className="neon-button min-h-[52px] px-5">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
        </button>
      )}
    </form>
  )
}
