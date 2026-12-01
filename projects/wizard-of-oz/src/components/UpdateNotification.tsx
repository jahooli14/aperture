import { useRegisterSW } from 'virtual:pwa-register/react';
import { motion, AnimatePresence } from 'framer-motion';
import { RefreshCw, X } from 'lucide-react';

export function UpdateNotification() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r: any) {
      console.log('SW Registered:', r);
    },
    onRegisterError(error: any) {
      console.error('SW registration error:', error);
    },
  });

  const handleUpdate = async () => {
    await updateServiceWorker(true);
  };

  const handleDismiss = () => {
    setNeedRefresh(false);
  };

  return (
    <AnimatePresence>
      {needRefresh && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:max-w-md z-50"
        >
          <div className="bg-white rounded-3xl shadow-elevated border border-linen-200/80 overflow-hidden">
            <div className="p-5">
              <div className="flex items-start gap-3.5">
                <div className="flex-shrink-0 w-10 h-10 rounded-full bg-primary-50 border border-primary-200/70 flex items-center justify-center">
                  <RefreshCw className="w-5 h-5 text-primary-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-serif text-base font-semibold text-ink-900 mb-1">
                    Update Available
                  </h3>
                  <p className="text-sm text-ink-500 mb-3.5 leading-relaxed">
                    A new version is ready. Update now for the latest features and improvements.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleUpdate}
                      className="flex-1 bg-primary-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary-700 active:bg-primary-800 shadow-warm transition-colors min-h-[44px] touch-manipulation"
                    >
                      Update Now
                    </button>
                    <button
                      type="button"
                      onClick={handleDismiss}
                      className="px-3 text-ink-400 hover:text-ink-900 hover:bg-linen-100 rounded-xl transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center touch-manipulation"
                      aria-label="Dismiss update notification"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
