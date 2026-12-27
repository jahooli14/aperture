/** One piece, big: the photo, the player or the link, and its title, words and day, all editable. */

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ExternalLink, Image as ImageIcon, Loader2, RotateCcw, RotateCw, Share2 } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { editOutput, listOutputs, removeOutput, replaceOutputImage, rotateOutputImage, type ProjectOutput } from '../../lib/projectOutputs'
import { pieceLabel, pieceName } from '../../lib/projectOutputsOps'
import { shortDate } from '../../lib/projectSpaceOps'
import { Sheet, PieceFieldsForm } from './Sheet'

/** A quiet text action: 44px tall, no box. */
const LINK = 'inline-flex items-center gap-1.5 min-h-[44px] text-[13px] font-semibold'

export function PieceSheet({
  item,
  total,
  projectTitle,
  nearbyNotes,
  isCover = false,
  usingPhotoCover = false,
  onSetCover,
  onResetCoverToAI,
  onChanged,
  onRemoved,
  onClose,
  saveLabel = 'Save',
}: {
  item: ProjectOutput
  total: number
  projectTitle?: string
  /** Walk/project notes captured around when this piece was made (±7 days). */
  nearbyNotes?: { id: string; text: string; at: string }[]
  isCover?: boolean
  usingPhotoCover?: boolean
  onSetCover?: () => Promise<void>
  onResetCoverToAI?: () => Promise<void>
  onChanged: (item: ProjectOutput) => void
  onRemoved: (id: string) => void
  onClose: () => void
  /** "Save, next one" while walking through pieces with no words. */
  saveLabel?: string
}) {
  const [title, setTitle] = useState(item.title ?? '')
  const [note, setNote] = useState(item.note ?? '')
  const [madeOn, setMadeOn] = useState(item.made_on)
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0)
  const [busy, setBusy] = useState(false)
  const [coverBusy, setCoverBusy] = useState(false)
  const [shareState, setShareState] = useState<'idle' | 'working' | 'copied'>('idle')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(item.url)
  const refreshedAudioRef = useRef(false)
  const photoInput = useRef<HTMLInputElement>(null)
  const mountedRef = useRef(true)
  const hasArtwork = (item.kind === 'image' && !!item.url) || (item.kind === 'link' && !!item.link_meta?.image)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    setAudioUrl(item.url)
    refreshedAudioRef.current = false
  }, [item.id, item.url])

  useEffect(() => {
    setRotation(0)
  }, [item.id])

  const recoverAudioUrl = async () => {
    if (refreshedAudioRef.current) return
    refreshedAudioRef.current = true
    try {
      const { items } = await listOutputs(item.project_id)
      if (!mountedRef.current) return
      const fresh = items.find(i => i.id === item.id)
      if (fresh?.url && fresh.url !== audioUrl) {
        setAudioUrl(fresh.url)
        onChanged(fresh)
      }
    } catch { /* offline or transient */ }
  }

  const fieldsChanged = title !== (item.title ?? '') || note !== (item.note ?? '') || madeOn !== item.made_on
  const changed = fieldsChanged || rotation !== 0

  const rotateBy = (delta: 90 | 270) => {
    setRotation(r => ((r + delta) % 360) as 0 | 90 | 180 | 270)
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      let updated = item
      if (rotation !== 0 && item.kind === 'image' && item.url) {
        updated = await rotateOutputImage(item.id, item.url, rotation)
      }
      if (fieldsChanged) {
        updated = await editOutput(item.id, { title, note, made_on: madeOn })
      }
      onChanged(updated)
      onClose()
    } catch {
      setError("That didn't save. Try again.")
    } finally {
      setBusy(false)
    }
  }

  // A different photo for this piece (owner, Dec 2026: "I want to change the
  // pic"). Saved at once; the title, words and day stay as they are.
  const replacePhoto = async (file: File) => {
    setBusy(true)
    setError(null)
    try {
      const updated = await replaceOutputImage(item.id, file)
      setRotation(0)
      onChanged(updated)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn't change the photo. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await removeOutput(item.id)
      onRemoved(item.id)
      onClose()
    } catch {
      setError("Couldn't remove it. Try again.")
      setBusy(false)
    }
  }

  const handleSendToSomeone = async () => {
    if (shareState === 'working') return
    setShareState('working')
    setError(null)
    try {
      const res = await api.post('utilities?resource=share-link', {
        kind: 'piece',
        id: item.id,
      }, { invalidateCache: false }) as { path?: string }
      if (!res?.path) throw new Error('No share link returned')
      const url = `${window.location.origin}${res.path}`
      const shareTitle = pieceName(item)
      const shareText = item.note?.trim() || projectTitle || shareTitle

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: shareTitle, text: shareText, url })
          if (mountedRef.current) setShareState('idle')
          return
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            if (mountedRef.current) setShareState('idle')
            return
          }
        }
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        if (mountedRef.current) {
          setShareState('copied')
          window.setTimeout(() => {
            if (mountedRef.current) setShareState('idle')
          }, 2600)
        }
        return
      }

      if (mountedRef.current) setShareState('idle')
    } catch {
      if (mountedRef.current) {
        setError("Couldn't make a link right now. Try again.")
        setShareState('idle')
      }
    }
  }

  return (
    <Sheet eyebrow={[projectTitle, pieceLabel(item, total)].filter(Boolean).join(' · ')} title={pieceName(item)} onClose={onClose} busy={busy}>
      {item.kind === 'image' && item.url && (
        <div className="space-y-2">
          <div className="w-full max-h-[50vh] flex items-center justify-center overflow-hidden rounded-xl">
            <a href={item.url} target="_blank" rel="noreferrer" className="block max-w-full max-h-[50vh]">
              <img
                src={item.url}
                alt={pieceName(item)}
                className="w-full max-h-[44vh] object-contain rounded-xl transition-transform duration-200"
                style={rotation !== 0 ? { transform: `rotate(${rotation}deg) scale(${rotation === 90 || rotation === 270 ? 0.72 : 1})` } : undefined}
              />
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-x-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => rotateBy(270)}
              className={`${LINK} disabled:opacity-40`} style={{ color: 'var(--brand-text-secondary)' }}
              aria-label="Rotate left 90 degrees"
            >
              <RotateCcw size={13} /> Rotate left
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => rotateBy(90)}
              className={`${LINK} disabled:opacity-40`} style={{ color: 'var(--brand-text-secondary)' }}
              aria-label="Rotate right 90 degrees"
            >
              <RotateCw size={13} /> Rotate right
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => photoInput.current?.click()}
              className={`${LINK} disabled:opacity-40`} style={{ color: 'var(--brand-text-secondary)' }}
            >
              <ImageIcon size={13} /> Replace photo
            </button>
            <input
              ref={photoInput} type="file" accept="image/*" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void replacePhoto(f) }}
            />
          </div>
        </div>
      )}
      {item.kind === 'audio' && audioUrl && (
        <audio
          controls
          preload="metadata"
          src={audioUrl}
          onLoadedMetadata={() => { refreshedAudioRef.current = false }}
          onError={() => { void recoverAudioUrl() }}
          className="w-full"
        />
      )}
      {item.kind === 'link' && item.link && (
        <a href={item.link} target="_blank" rel="noreferrer" className="glass-card-subtle flex items-center gap-3 p-3 rounded-xl">
          {item.link_meta?.image && (
            <img
              src={item.link_meta.image}
              alt=""
              decoding="async"
              onError={e => { e.currentTarget.style.display = 'none' }}
              className="h-14 w-14 rounded-lg object-cover flex-shrink-0"
            />
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] truncate" style={{ color: 'var(--brand-text-primary)' }}>{item.link_meta?.title ?? item.link}</span>
            <span className="block text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
              {item.link_meta?.site ?? (() => { try { return new URL(item.link).hostname } catch { return item.link } })()}
            </span>
          </span>
          <ExternalLink size={15} style={{ color: 'var(--peach)' }} />
        </a>
      )}

      {hasArtwork && (onSetCover || onResetCoverToAI) && (
        <div className="flex flex-wrap items-center gap-x-4">
          {isCover ? (
            <>
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-semibold"
                style={{ background: 'var(--butter)', color: 'var(--ink)' }}
              >
                <Check size={13} strokeWidth={2.5} /> Project cover
              </span>
              {onResetCoverToAI && (
                <button
                  type="button"
                  disabled={busy || coverBusy}
                  onClick={async () => {
                    setCoverBusy(true)
                    setError(null)
                    try {
                      await onResetCoverToAI()
                    } catch {
                      setError("Couldn't switch back to the AI cover. Try again.")
                    } finally {
                      setCoverBusy(false)
                    }
                  }}
                  className={`${LINK} disabled:opacity-50`} style={{ color: 'var(--brand-text-secondary)' }}
                >
                  {coverBusy ? <Loader2 size={12} className="animate-spin" /> : <ImageIcon size={12} />}
                  Use illustrated cover
                </button>
              )}
            </>
          ) : (
            <>
              {onSetCover && (
                <button
                  type="button"
                  disabled={busy || coverBusy}
                  onClick={async () => {
                    setCoverBusy(true)
                    setError(null)
                    try {
                      await onSetCover()
                    } catch {
                      setError("Couldn't set project cover. Try again.")
                    } finally {
                      setCoverBusy(false)
                    }
                  }}
                  className={`${LINK} disabled:opacity-50`} style={{ color: 'var(--brand-text-primary)' }}
                >
                  {coverBusy ? <Loader2 size={12} className="animate-spin" /> : <ImageIcon size={12} />}
                  Use as project cover
                </button>
              )}
              {usingPhotoCover && onResetCoverToAI && (
                <button
                  type="button"
                  disabled={busy || coverBusy}
                  onClick={async () => {
                    setCoverBusy(true)
                    setError(null)
                    try {
                      await onResetCoverToAI()
                    } catch {
                      setError("Couldn't switch back to the AI cover. Try again.")
                    } finally {
                      setCoverBusy(false)
                    }
                  }}
                  className={`${LINK} disabled:opacity-50`} style={{ color: 'var(--brand-text-secondary)' }}
                >
                  <ImageIcon size={12} /> Use illustrated cover
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4">
        <button
          type="button"
          disabled={busy || shareState === 'working'}
          onClick={() => { void handleSendToSomeone() }}
          className={`${LINK} disabled:opacity-50`}
          style={{ color: shareState === 'copied' ? 'var(--txt)' : 'var(--brand-text-secondary)' }}
        >
          {shareState === 'working' ? (
            <Loader2 size={13} className="animate-spin" />
          ) : shareState === 'copied' ? (
            <Check size={13} strokeWidth={2.5} />
          ) : (
            <Share2 size={13} />
          )}
          {shareState === 'copied' ? 'Link copied' : 'Send to someone'}
        </button>
      </div>

      <PieceFieldsForm
        title={title} setTitle={setTitle} note={note} setNote={f => setNote(f)} madeOn={madeOn} setMadeOn={setMadeOn}
        titlePlaceholder="Title" disabled={busy}
      />

      {nearbyNotes && nearbyNotes.length > 0 && (
        <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--edge)' }}>
          <p className="eyebrow">Thoughts &amp; inspiration around this piece</p>
          <ul className="space-y-1.5">
            {nearbyNotes.map(n => (
              <li key={n.id}>
                <Link
                  to={`/memories?id=${encodeURIComponent(n.id)}`}
                  onClick={onClose}
                  className="block rounded-xl p-2.5 text-[13px] leading-snug transition-colors hover:bg-[var(--raised-2)]"
                  style={{ background: 'var(--brand-bg)', border: '1px solid var(--edge)', color: 'var(--txt)' }}
                >
                  <span className="line-clamp-3">“{n.text}”</span>
                  <span className="block text-[11px] mt-1" style={{ color: 'var(--brand-text-muted)' }}>
                    {shortDate(n.at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}

      <div className="flex items-center justify-between gap-3">
        <button onClick={() => (confirming ? void remove() : setConfirming(true))} disabled={busy} className="text-[13px] min-h-[40px]" style={{ color: 'var(--brand-text-muted)' }}>
          {confirming ? 'Tap again to remove it' : 'Remove'}
        </button>
        <button onClick={() => { void save() }} disabled={busy || !changed} className="neon-button px-5 py-2.5 rounded-xl font-semibold text-[15px] flex items-center gap-2 disabled:opacity-40">
          {busy && <Loader2 size={14} className="animate-spin" />} {saveLabel}
        </button>
      </div>
    </Sheet>
  )
}
