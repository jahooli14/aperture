/** One photo from a project's notes, large, with the words it was saved with. */

import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { shortDate } from '../../lib/projectSpaceOps'

export function SpacePhotoView({ url, words, at, onClose }: { url: string; words: string; at: string; onClose: () => void }) {
  return createPortal(
    <motion.div
      className="fixed inset-0 z-[70] flex flex-col"
      style={{ background: 'rgba(0,0,0,0.92)' }}
      role="dialog" aria-modal="true" aria-label="Photo"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}
      onClick={onClose}
    >
      <div className="flex justify-end p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button onClick={onClose} aria-label="Close" className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center" style={{ color: 'var(--brand-text-secondary)' }}>
          <X size={20} />
        </button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center px-3">
        <img src={url} alt={words || 'Photo'} className="max-w-full max-h-full object-contain rounded-lg" onClick={e => e.stopPropagation()} />
      </div>
      <div className="px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-1" onClick={e => e.stopPropagation()}>
        <p className="eyebrow">{shortDate(at)}</p>
        {words && <p className="text-[15px] leading-relaxed" style={{ color: 'var(--brand-text-primary)' }}>{words}</p>}
      </div>
    </motion.div>,
    document.body,
  )
}
