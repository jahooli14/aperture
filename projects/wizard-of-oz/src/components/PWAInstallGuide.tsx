import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Smartphone, Share, Plus, Download, MoreVertical, X } from 'lucide-react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallGuideProps {
  onDismiss: () => void;
  deferredPrompt?: BeforeInstallPromptEvent | null;
  onPromptInstall?: () => Promise<void> | void;
}

export function PWAInstallGuide({
  onDismiss,
  deferredPrompt,
  onPromptInstall,
}: PWAInstallGuideProps) {
  const [installing, setInstalling] = useState(false);

  const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss]);

  const handleInstallClick = async () => {
    if (!onPromptInstall) return;
    setInstalling(true);
    try {
      await onPromptInstall();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink-900/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onDismiss}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl border border-linen-200/80 w-full max-w-md shadow-elevated relative"
      >
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close install guide"
          className="absolute top-4 right-4 p-2 text-ink-400 hover:text-ink-900 rounded-full hover:bg-linen-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 sm:p-7">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-50 border border-primary-200/70 rounded-full mb-4 shadow-soft">
              <Smartphone className="w-7 h-7 text-primary-600" />
            </div>
            <h2
              id="pwa-install-guide-title"
              className="font-serif text-2xl font-semibold text-ink-900 mb-2 tracking-tight"
            >
              Install Pupils as an App
            </h2>
            <p className="text-ink-500 text-sm leading-relaxed">
              Launch from your home screen for one-tap daily photo capture
            </p>
          </div>

          {isIOS ? (
            <>
              <div className="bg-linen-50 border border-linen-200/80 rounded-2xl p-4 sm:p-5 mb-4">
                <p className="text-sm font-semibold text-ink-900 mb-3.5">
                  How to install on iPhone / iPad:
                </p>
                <ol className="text-sm text-ink-700 space-y-3.5">
                  <li className="flex items-start gap-3">
                    <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-xs font-bold tabular-nums">
                      1
                    </span>
                    <div className="flex-1">
                      <p className="font-medium text-ink-900">Tap the Share button</p>
                      <div className="flex items-center gap-1.5 mt-1 text-ink-500">
                        <Share className="w-4 h-4 text-primary-600" />
                        <span className="text-xs">(at the bottom of Safari)</span>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-xs font-bold tabular-nums">
                      2
                    </span>
                    <div className="flex-1">
                      <p className="font-medium text-ink-900">
                        Scroll and tap "Add to Home Screen"
                      </p>
                      <div className="flex items-center gap-1.5 mt-1 text-ink-500">
                        <Plus className="w-4 h-4 text-primary-600" />
                        <span className="text-xs">(may need to scroll down)</span>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-xs font-bold tabular-nums">
                      3
                    </span>
                    <div className="flex-1">
                      <p className="font-medium text-ink-900">Tap "Add" in the top right</p>
                      <span className="text-xs text-ink-500">
                        Done! The Pupils icon will appear on your home screen
                      </span>
                    </div>
                  </li>
                </ol>
              </div>

              <div className="bg-gold-50 border border-gold-200/80 rounded-2xl p-3.5 mb-5">
                <p className="text-xs text-ink-700 leading-relaxed">
                  <strong className="font-semibold text-ink-900">Tip:</strong> Install from Safari while signed in so your session carries over.
                </p>
              </div>

              <button
                type="button"
                onClick={onDismiss}
                className="w-full bg-linen-100 hover:bg-linen-200/80 text-ink-700 font-semibold py-3 px-4 rounded-xl transition-colors min-h-[44px]"
              >
                Got it!
              </button>
            </>
          ) : deferredPrompt && onPromptInstall ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleInstallClick}
                disabled={installing}
                className="w-full bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white font-semibold py-3.5 px-4 rounded-xl transition-colors shadow-warm flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-60"
              >
                <Download className="w-5 h-5" />
                <span>{installing ? 'Opening installer…' : 'Install Pupils'}</span>
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="w-full bg-linen-100 hover:bg-linen-200/80 text-ink-700 font-medium py-3 px-4 rounded-xl transition-colors min-h-[44px]"
              >
                Not now
              </button>
            </div>
          ) : (
            <>
              <div className="bg-linen-50 border border-linen-200/80 rounded-2xl p-4 sm:p-5 mb-5">
                <p className="text-sm font-semibold text-ink-900 mb-3.5">
                  {isAndroid ? 'How to install on Android:' : 'How to install from your browser:'}
                </p>
                <ol className="text-sm text-ink-700 space-y-3.5">
                  <li className="flex items-start gap-3">
                    <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-xs font-bold tabular-nums">
                      1
                    </span>
                    <div className="flex-1">
                      <p className="font-medium text-ink-900 flex items-center gap-1 flex-wrap">
                        {isAndroid ? (
                          <>
                            Tap the browser menu <MoreVertical className="w-4 h-4 inline text-primary-600" />
                          </>
                        ) : (
                          'Look for the install icon in your address bar (or open the browser menu)'
                        )}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-xs font-bold tabular-nums">
                      2
                    </span>
                    <div className="flex-1">
                      <p className="font-medium text-ink-900">
                        Select "Install app" or "Add to Home screen"
                      </p>
                    </div>
                  </li>
                </ol>
              </div>

              <button
                type="button"
                onClick={onDismiss}
                className="w-full bg-linen-100 hover:bg-linen-200/80 text-ink-700 font-semibold py-3 px-4 rounded-xl transition-colors min-h-[44px]"
              >
                Got it!
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
