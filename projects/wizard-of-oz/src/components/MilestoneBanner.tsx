import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Info } from 'lucide-react';
import { useSettingsStore } from '../stores/useSettingsStore';
import { getUpcomingMilestones, calculateAgeInWeeks, formatAgeRange, type Milestone } from '../data/milestones';

const DISMISSED_MILESTONES_KEY = 'dismissed-milestones';

export function MilestoneBanner() {
  const { settings } = useSettingsStore();
  const [currentMilestone, setCurrentMilestone] = useState<Milestone | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [dismissedMilestones, setDismissedMilestones] = useState<string[]>([]);

  useEffect(() => {
    // Load dismissed milestones from localStorage
    const dismissed = localStorage.getItem(DISMISSED_MILESTONES_KEY);
    if (dismissed) {
      setDismissedMilestones(JSON.parse(dismissed));
    }
  }, []);

  useEffect(() => {
    if (!settings?.baby_birthdate) return;

    const babyAgeWeeks = calculateAgeInWeeks(settings.baby_birthdate);
    const upcomingMilestones = getUpcomingMilestones(babyAgeWeeks);

    // Filter out dismissed milestones
    const visibleMilestones = upcomingMilestones.filter(
      (m) => !dismissedMilestones.includes(m.id)
    );

    // Show the first non-dismissed milestone
    if (visibleMilestones.length > 0) {
      setCurrentMilestone(visibleMilestones[0]);
    } else {
      setCurrentMilestone(null);
    }
  }, [settings?.baby_birthdate, dismissedMilestones]);

  const handleDismiss = () => {
    if (!currentMilestone) return;

    const newDismissed = [...dismissedMilestones, currentMilestone.id];
    setDismissedMilestones(newDismissed);
    localStorage.setItem(DISMISSED_MILESTONES_KEY, JSON.stringify(newDismissed));
    setCurrentMilestone(null);
  };

  if (!currentMilestone) return null;

  const categoryBadges = {
    physical: 'bg-primary-100/80 text-primary-700 border border-primary-200/70',
    social: 'bg-gold-100/90 text-gold-600 border border-gold-200/80',
    communication: 'bg-linen-200/80 text-ink-700 border border-linen-300/60',
    cognitive: 'bg-sage-100/90 text-sage-700 border border-sage-200/80',
  };

  const badgeClass = categoryBadges[currentMilestone.category];

  const categoryLabels = {
    physical: 'Physical',
    social: 'Social',
    communication: 'Communication',
    cognitive: 'Learning',
  };

  return (
    <>
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          className="bg-gradient-to-r from-gold-50/80 to-linen-50 border border-gold-200/70 rounded-2xl p-4 sm:p-5 mb-6 shadow-soft relative"
        >
          <button
            onClick={handleDismiss}
            className="absolute top-3 right-3 p-1.5 text-ink-400 hover:text-ink-700 hover:bg-white/70 transition-colors rounded-full"
            aria-label="Dismiss milestone"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-start gap-3.5 pr-8">
            <div
              className="w-12 h-12 rounded-2xl bg-white/85 border border-gold-200/60 shadow-soft flex items-center justify-center text-2xl flex-shrink-0"
              aria-hidden="true"
            >
              {currentMilestone.icon}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className={`text-[11px] font-semibold tracking-wide uppercase px-2.5 py-0.5 rounded-full ${badgeClass}`}>
                  {categoryLabels[currentMilestone.category]}
                </span>
                <span className="text-xs text-ink-500 font-medium tabular-nums">
                  {formatAgeRange(
                    currentMilestone.ageRangeWeeks.start,
                    currentMilestone.ageRangeWeeks.end
                  )}
                </span>
              </div>

              <h3 className="font-serif text-lg font-semibold text-ink-900 mb-1 leading-snug">
                {currentMilestone.title}
              </h3>

              <p className="text-sm text-ink-700 leading-relaxed">
                {currentMilestone.description}
              </p>

              <button
                onClick={() => setShowInfo(true)}
                className="mt-3 text-xs font-medium text-sage-700 hover:text-sage-600 bg-sage-50/90 hover:bg-sage-100/80 border border-sage-200/80 px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 transition-colors"
              >
                <Info className="w-3.5 h-3.5" />
                About milestones
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Info Modal */}
      <AnimatePresence>
        {showInfo && (
          <div
            className="fixed inset-0 z-50 bg-ink-900/45 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowInfo(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-linen-50 border border-linen-200 rounded-3xl p-6 max-w-md w-full shadow-elevated"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 mb-4">
                <h2 className="font-serif text-xl font-semibold text-ink-900">
                  About Developmental Milestones
                </h2>
                <button
                  onClick={() => setShowInfo(false)}
                  className="p-1.5 text-ink-400 hover:text-ink-700 hover:bg-linen-100 rounded-full transition-colors"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3.5 text-sm text-ink-700 leading-relaxed">
                <p className="font-semibold text-ink-900">
                  Every baby is unique and develops at their own pace.
                </p>

                <p>
                  These milestones are based on NHS guidance and represent a rough guide to
                  typical development — not a checklist or test.
                </p>

                <p>
                  There's a wide range of normal development. Some babies reach milestones
                  earlier, some later. Both are perfectly normal!
                </p>

                <div className="bg-sage-50/90 border border-sage-200/80 rounded-2xl p-3.5">
                  <p className="text-xs text-sage-700 leading-relaxed">
                    <strong className="text-sage-700">Remember:</strong> If you have any concerns about your baby's
                    development, speak to your health visitor or GP. They're there to support
                    you, not to judge.
                  </p>
                </div>

                <p className="text-xs text-ink-400">
                  Source: NHS Start4Life and NHS.uk developmental guidance
                </p>
              </div>

              <button
                onClick={() => setShowInfo(false)}
                className="mt-6 w-full bg-primary-600 hover:bg-primary-700 text-white font-semibold py-3 px-4 rounded-2xl shadow-warm transition-colors"
              >
                Got it
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
