/**
 * PWA Install Banner
 * Prompts users to install the app on their device
 */

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Download, X, Smartphone } from 'lucide-react'
import { usePWA } from '../hooks/usePWA'
import { haptic } from '../utils/haptics'

export function PWAInstallBanner() {
  const { isInstallable, isInstalled, promptInstall, dismissInstall } = usePWA()
  const [showBanner, setShowBanner] = useState(false)

  useEffect(() => {
    // Check if user previously dismissed
    const dismissed = localStorage.getItem('pwa-install-dismissed')
    if (dismissed) {
      const dismissedTime = parseInt(dismissed)
      const daysSinceDismiss = (Date.now() - dismissedTime) / (1000 * 60 * 60 * 24)

      // Show again after 7 days
      if (daysSinceDismiss < 7) {
        return
      }
    }

    // Show banner if installable and not already installed
    if (isInstallable && !isInstalled) {
      // Delay showing banner by 3 seconds to not interrupt initial load
      const timer = setTimeout(() => {
        setShowBanner(true)
      }, 3000)
      return () => clearTimeout(timer)
    }
  }, [isInstallable, isInstalled])

  const handleInstall = async () => {
    haptic.light()
    setShowBanner(false)
    await promptInstall()
  }

  const handleDismiss = () => {
    haptic.light()
    setShowBanner(false)
    dismissInstall()
  }

  if (!showBanner) return null

  return (
    <AnimatePresence>
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        className="fixed bottom-24 left-4 right-4 z-50 md:left-auto md:right-8 md:w-96"
      >
        <div
          className="glass-card-strong border rounded-2xl p-5 shadow-lg relative"
          style={{
            background: 'var(--raised)',
            borderColor: 'var(--edge-bold)',
            color: 'var(--txt)',
          }}
        >
          {/* Close Button */}
          <button
            onClick={handleDismiss}
            aria-label="Dismiss"
            className="absolute top-2.5 right-2.5 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors hover:bg-[var(--raised-2)]"
            style={{ color: 'var(--brand-text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>

          {/* Icon */}
          <div className="flex items-start gap-4 mb-4 pr-8">
            <div
              className="flex-shrink-0 h-11 w-11 rounded-xl flex items-center justify-center"
              style={{
                background: 'var(--raised-2)',
                border: '1px solid var(--edge)',
                color: 'var(--txt)',
              }}
            >
              <Smartphone className="h-5 w-5" />
            </div>

            <div className="flex-1 min-w-0">
              <h3 className="text-base font-bold mb-1" style={{ color: 'var(--txt)' }}>
                Install Theseus
              </h3>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
                Add to your home screen. Works offline, loads faster.
              </p>
            </div>
          </div>

          {/* Features */}
          <div className="space-y-2 mb-4">
            {[
              'Works offline',
              'Loads faster',
              'Lives on your home screen',
              'No browser bar'
            ].map((feature, index) => (
              <div key={index} className="flex items-center gap-2 text-sm" style={{ color: 'var(--brand-text-secondary)' }}>
                <div className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--edge-bold)' }} />
                {feature}
              </div>
            ))}
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              onClick={handleDismiss}
              className="flex-1 min-h-[42px] px-4 py-2.5 rounded-xl font-medium border transition-colors hover:bg-[var(--raised-2)]"
              style={{
                borderColor: 'var(--edge)',
                color: 'var(--brand-text-secondary)',
              }}
            >
              Not now
            </button>
            <button
              onClick={handleInstall}
              className="flex-1 min-h-[42px] px-4 py-2.5 rounded-xl font-medium flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
              style={{
                background: 'var(--txt)',
                color: 'var(--paper)',
              }}
            >
              <Download className="h-4 w-4" />
              Install
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  )
}
