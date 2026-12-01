import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Info, Check, Calendar, Camera, X } from 'lucide-react';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useMilestoneStore } from '../stores/useMilestoneStore';
import { usePhotoStore } from '../stores/usePhotoStore';
import { milestones, calculateAgeInWeeks, formatAgeRange, type Milestone } from '../data/milestones';
import { formatDateForDisplay, getTodayLocalDateString } from '../lib/dateUtils';

export function MilestonesView() {
  const { settings } = useSettingsStore();
  const { fetchAchievements, addAchievement, updateAchievement, deleteAchievement, isAchieved, getAchievement, error: milestoneError } = useMilestoneStore();
  const { photos } = usePhotoStore();
  const [showInfo, setShowInfo] = useState(false);
  const [expandedCategory, setExpandedCategory] = useState<string | null>('all');
  const [selectedMilestone, setSelectedMilestone] = useState<Milestone | null>(null);
  const [achievementDate, setAchievementDate] = useState('');
  const [achievementNotes, setAchievementNotes] = useState('');
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);

  // Fetch achievements on mount
  useEffect(() => {
    fetchAchievements();
  }, [fetchAchievements]);

  const babyAgeWeeks = settings?.baby_birthdate ? calculateAgeInWeeks(settings.baby_birthdate) : 0;
  const achievedCount = milestones.filter((m) => isAchieved(m.id)).length;
  const totalMilestones = milestones.length;
  const progressPct = totalMilestones > 0 ? Math.round((achievedCount / totalMilestones) * 100) : 0;

  // Group milestones by category
  const milestonesByCategory = {
    physical: milestones.filter((m) => m.category === 'physical'),
    social: milestones.filter((m) => m.category === 'social'),
    communication: milestones.filter((m) => m.category === 'communication'),
    cognitive: milestones.filter((m) => m.category === 'cognitive'),
  };

  const categoryInfo = {
    physical: {
      label: 'Physical Development',
      description: 'Movement, coordination, and motor skills',
    },
    social: {
      label: 'Social Development',
      description: 'Interactions, relationships, and emotional responses',
    },
    communication: {
      label: 'Communication',
      description: 'Language, sounds, and expressing needs',
    },
    cognitive: {
      label: 'Learning & Thinking',
      description: 'Problem-solving, understanding, and imagination',
    },
  };

  const handleMilestoneClick = (milestone: Milestone) => {
    if (isAchieved(milestone.id)) {
      // If already achieved, allow user to edit or unmark
      const achievement = getAchievement(milestone.id);
      if (achievement) {
        // Open dialog to edit the achievement
        setSelectedMilestone(milestone);
        setAchievementDate(achievement.achieved_date);
        setAchievementNotes(achievement.notes || '');
        setSelectedPhotoId(achievement.photo_id || null);
      }
    } else {
      // Open achievement dialog to mark as new
      const today = getTodayLocalDateString();
      const todayPhoto = photos.find(photo => photo.upload_date === today);

      setSelectedMilestone(milestone);
      setAchievementDate(today);
      setAchievementNotes('');
      setSelectedPhotoId(todayPhoto?.id || null);
    }
  };

  const handleSaveAchievement = async () => {
    if (!selectedMilestone || !achievementDate) return;

    try {
      // Ensure photo_id is properly null if not selected
      const photoId = selectedPhotoId && selectedPhotoId !== '' ? selectedPhotoId : null;
      const milestoneNotes = achievementNotes?.trim();

      const existingAchievement = getAchievement(selectedMilestone.id);

      if (existingAchievement) {
        // Update existing achievement
        await updateAchievement(existingAchievement.id, {
          achieved_date: achievementDate,
          photo_id: photoId,
          notes: milestoneNotes || null,
        });
      } else {
        // Create new achievement
        await addAchievement({
          milestone_id: selectedMilestone.id,
          achieved_date: achievementDate,
          photo_id: photoId,
          notes: milestoneNotes || null,
        });
      }

      // Success - close dialog and reset form
      setSelectedMilestone(null);
      setAchievementDate('');
      setAchievementNotes('');
      setSelectedPhotoId(null);
    } catch (error) {
      console.error('Failed to save achievement:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      alert(`Failed to save milestone: ${errorMessage}\n\nPlease check the console for more details.`);
    }
  };

  const getMilestoneStatus = (milestone: Milestone): 'upcoming' | 'current' | 'past' => {
    if (babyAgeWeeks < milestone.ageRangeWeeks.start - milestone.advanceNoticeWeeks) {
      return 'upcoming';
    } else if (babyAgeWeeks <= milestone.ageRangeWeeks.end) {
      return 'current';
    } else {
      return 'past';
    }
  };

  const renderMilestone = (milestone: Milestone) => {
    const status = getMilestoneStatus(milestone);
    const achieved = isAchieved(milestone.id);
    const achievement = getAchievement(milestone.id);
    const isLookOut = status === 'current' && !achieved;

    const cardClasses = achieved
      ? 'bg-sage-50/70 border-sage-200/80 hover:border-sage-500/40'
      : isLookOut
        ? 'bg-gold-50/70 border-gold-200/80 hover:border-gold-500/50 shadow-soft'
        : `bg-linen-50/60 border-linen-200/80 hover:border-primary-300/70 hover:bg-white ${
            status === 'past' ? 'opacity-70' : ''
          }`;

    return (
      <motion.button
        key={milestone.id}
        type="button"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={() => handleMilestoneClick(milestone)}
        className={`${cardClasses} border rounded-2xl p-4 w-full text-left transition-all hover:shadow-soft`}
      >
        <div className="flex items-start gap-3.5">
          {/* Checkbox */}
          <div className="flex-shrink-0 mt-1">
            <div
              className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                achieved
                  ? 'bg-sage-600 border-sage-600 shadow-sm'
                  : isLookOut
                    ? 'border-gold-500/60 bg-white/80 hover:border-gold-600'
                    : 'border-linen-300 bg-white hover:border-primary-400'
              }`}
            >
              {achieved && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
            </div>
          </div>

          <div className="text-2xl sm:text-3xl flex-shrink-0 leading-none mt-0.5" aria-hidden="true">
            {milestone.icon}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
              <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-white/90 border border-linen-200/80 text-ink-500 tabular-nums">
                {formatAgeRange(milestone.ageRangeWeeks.start, milestone.ageRangeWeeks.end)}
              </span>
              {isLookOut && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-gold-100 text-gold-600 border border-gold-200/70">
                  ✨ Look out for this
                </span>
              )}
              {achieved && achievement && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sage-100 text-sage-700 border border-sage-200/70 tabular-nums">
                  ✓ Achieved {formatDateForDisplay(achievement.achieved_date)}
                </span>
              )}
            </div>

            <h4
              className={`font-semibold text-sm sm:text-base mb-0.5 ${
                achieved ? 'text-sage-700' : 'text-ink-900'
              }`}
            >
              {milestone.title}
            </h4>
            <p className="text-xs sm:text-sm text-ink-500 leading-relaxed">
              {milestone.description}
            </p>

            {/* Show photo and notes if tagged */}
            {achieved && achievement && (achievement.photo_id || achievement.notes) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-ink-500">
                {achievement.photo_id && (
                  <span className="inline-flex items-center gap-1 bg-white/80 border border-sage-200/70 text-sage-700 px-2.5 py-1 rounded-full">
                    <Camera className="w-3 h-3" />
                    Photo attached
                  </span>
                )}
                {achievement.notes && (
                  <span className="bg-white/80 border border-sage-200/70 text-ink-700 px-2.5 py-1 rounded-xl italic">
                    "{achievement.notes}"
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </motion.button>
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Migration Error Banner */}
      {milestoneError && milestoneError.includes('table has not been created') && (
        <div className="p-6 bg-primary-50 border border-primary-200 rounded-3xl shadow-soft">
          <h3 className="text-lg font-serif font-semibold text-primary-900 mb-2">
            ⚙️ Setup Required
          </h3>
          <p className="text-sm text-primary-800 mb-4">
            The milestones feature requires a database migration to be run.
          </p>
          <div className="bg-white p-4 rounded-2xl border border-primary-200/80">
            <p className="text-sm font-semibold text-ink-900 mb-2">To fix this:</p>
            <ol className="text-sm text-ink-700 space-y-2 list-decimal list-inside">
              <li>
                Go to your{' '}
                <a
                  href="https://supabase.com/dashboard"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-600 hover:underline font-medium"
                >
                  Supabase Dashboard
                </a>
              </li>
              <li>Open the SQL Editor</li>
              <li>
                Copy and run the contents of{' '}
                <code className="bg-linen-100 px-2 py-0.5 rounded text-xs text-ink-900">
                  supabase/migrations/006_add_milestone_tracking.sql
                </code>
              </li>
              <li>Reload this page</li>
            </ol>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 bg-primary-600 text-white px-5 py-2.5 rounded-full hover:bg-primary-700 transition-colors text-sm font-semibold shadow-warm"
          >
            Reload Page
          </button>
        </div>
      )}

      {/* Warm Editorial Progress Summary Card */}
      <div className="bg-gradient-to-br from-white to-sage-50/60 border border-linen-200 rounded-3xl shadow-card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sage-600 mb-1">
              Keepsake Journal
            </p>
            <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-ink-900 mb-2">
              {settings?.baby_name?.trim()
                ? `${settings.baby_name.trim()}'s Milestones`
                : 'Developmental Milestones'}
            </h2>
            <p className="text-ink-500 text-sm leading-relaxed">
              Based on NHS guidance. Every baby develops at their own pace — these are gentle guides, never a checklist.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowInfo(true)}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-ink-700 hover:text-primary-700 bg-white/90 hover:bg-white border border-linen-200 px-3.5 py-2 rounded-full shadow-soft transition-colors flex-shrink-0"
          >
            <Info className="w-4 h-4 text-sage-600" />
            <span>About milestones</span>
          </button>
        </div>

        {/* Smooth Sage Progress Bar */}
        <div className="mt-5 pt-4 border-t border-linen-200/80">
          <div className="flex items-center justify-between text-xs sm:text-sm mb-2">
            <span className="font-medium text-ink-700">Moments celebrated</span>
            <span className="font-semibold text-sage-700 tabular-nums">
              {achievedCount} of {totalMilestones} ({progressPct}%)
            </span>
          </div>
          <div className="w-full h-2.5 bg-linen-200/70 rounded-full overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              className="h-full bg-gradient-to-r from-sage-500 to-sage-600 rounded-full"
            />
          </div>

          {settings?.baby_birthdate && (
            <div className="mt-4 flex items-center gap-2 text-xs sm:text-sm text-ink-700 bg-gold-50/75 border border-gold-200/70 rounded-2xl px-3.5 py-2.5">
              <span aria-hidden="true">✨</span>
              <p className="tabular-nums">
                <strong className="font-semibold text-ink-900">
                  Approximately {Math.floor(babyAgeWeeks / 4)} months old
                </strong>{' '}
                — milestones highlighted in warm gold are right around this stage.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Warm Linen Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setExpandedCategory('all')}
          className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all ${
            expandedCategory === 'all'
              ? 'bg-ink-900 text-white shadow-soft'
              : 'bg-linen-100 text-ink-700 hover:bg-linen-200/80 border border-linen-200/60'
          }`}
        >
          All Milestones
        </button>
        {Object.entries(categoryInfo).map(([key, info]) => (
          <button
            key={key}
            type="button"
            onClick={() => setExpandedCategory(expandedCategory === key ? null : key)}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all ${
              expandedCategory === key
                ? 'bg-ink-900 text-white shadow-soft'
                : 'bg-linen-100 text-ink-700 hover:bg-linen-200/80 border border-linen-200/60'
            }`}
          >
            {info.label}
          </button>
        ))}
      </div>

      {/* Milestones List */}
      <div className="space-y-5">
        {(expandedCategory === 'all'
          ? Object.entries(milestonesByCategory)
          : [[expandedCategory, milestonesByCategory[expandedCategory as keyof typeof milestonesByCategory]]]
        ).map(([category, categoryMilestones]) => {
          const info = categoryInfo[category as keyof typeof categoryInfo];
          if (!categoryMilestones || !Array.isArray(categoryMilestones)) return null;

          const categoryAchieved = categoryMilestones.filter((m: Milestone) => isAchieved(m.id)).length;

          return (
            <div
              key={String(category)}
              className="bg-white rounded-3xl shadow-card border border-linen-200/80 p-5 sm:p-6"
            >
              <div className="flex items-baseline justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-lg sm:text-xl font-serif font-semibold text-ink-900 mb-0.5">
                    {info.label}
                  </h3>
                  <p className="text-xs sm:text-sm text-ink-500">{info.description}</p>
                </div>
                <span className="text-xs font-medium text-sage-700 bg-sage-50 border border-sage-200/80 px-2.5 py-1 rounded-full tabular-nums flex-shrink-0">
                  {categoryAchieved}/{categoryMilestones.length}
                </span>
              </div>

              <div className="space-y-3">
                {categoryMilestones.map((milestone: Milestone) =>
                  renderMilestone(milestone)
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Info Modal */}
      {showInfo && (
        <div
          className="fixed inset-0 z-50 bg-ink-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowInfo(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl border border-linen-200 p-6 max-w-md w-full shadow-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <h2 className="text-xl font-serif font-semibold text-ink-900">
                About Developmental Milestones
              </h2>
              <button
                type="button"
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

              <div className="bg-gold-50/90 border border-gold-200/80 rounded-2xl p-3.5">
                <p className="text-xs text-ink-700 leading-relaxed">
                  <strong className="text-gold-600">Important:</strong> These milestones are for information only.
                  If you have any concerns about your baby's development, always speak to
                  your health visitor or GP.
                </p>
              </div>

              <div className="bg-sage-50/90 border border-sage-200/80 rounded-2xl p-3.5">
                <p className="text-xs text-ink-700 leading-relaxed">
                  <strong className="text-sage-700">Did you know?</strong> Not all babies crawl — some shuffle on
                  their bottoms instead, and that's completely normal! Every child finds
                  their own way to develop.
                </p>
              </div>

              <p className="text-xs text-ink-400">
                Source: NHS Start4Life and NHS.uk developmental guidance
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowInfo(false)}
              className="mt-6 w-full bg-linen-100 hover:bg-linen-200/80 text-ink-900 font-semibold py-3 px-4 rounded-full transition-colors text-sm"
            >
              Got it
            </button>
          </motion.div>
        </div>
      )}

      {/* Achievement Dialog */}
      <AnimatePresence>
        {selectedMilestone && (
          <div
            className="fixed inset-0 z-50 bg-ink-900/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedMilestone(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl border border-linen-200 p-6 max-w-lg w-full shadow-elevated max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <span className="text-3xl leading-none">{selectedMilestone.icon}</span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sage-600">
                      Milestone Memory
                    </p>
                    <h2 className="text-xl font-serif font-semibold text-ink-900">
                      {isAchieved(selectedMilestone.id) ? 'Edit Milestone' : 'Mark as Achieved'}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMilestone(null)}
                  className="p-1.5 text-ink-400 hover:text-ink-700 hover:bg-linen-100 rounded-full transition-colors"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <h3 className="font-semibold text-ink-900 bg-linen-50 border border-linen-200/80 rounded-2xl px-4 py-3 mb-4 text-sm sm:text-base">
                {selectedMilestone.title}
              </h3>

              <div className="space-y-4">
                {/* Date picker */}
                <div>
                  <label className="block text-sm font-medium text-ink-700 mb-1.5">
                    <Calendar className="w-4 h-4 inline mr-1.5 text-primary-600" />
                    Date achieved
                  </label>
                  <input
                    type="date"
                    value={achievementDate}
                    onChange={(e) => setAchievementDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-linen-50/60 border border-linen-200 rounded-xl text-ink-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition-all"
                  />
                  <p className="text-xs text-ink-400 mt-1">
                    In case you're marking it after the fact
                  </p>
                </div>

                {/* Info about auto-linking */}
                {selectedPhotoId && (
                  <div className="p-3.5 bg-sage-50/80 border border-sage-200/80 rounded-2xl">
                    <p className="text-sm text-sage-700 flex items-center gap-2">
                      <Camera className="w-4 h-4 flex-shrink-0" />
                      <span>
                        Linked to a photo from{' '}
                        {new Date(achievementDate).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </p>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label className="block text-sm font-medium text-ink-700 mb-1.5">
                    Notes (optional)
                  </label>
                  <textarea
                    value={achievementNotes}
                    onChange={(e) => setAchievementNotes(e.target.value)}
                    placeholder="Add any sweet details about this moment..."
                    rows={3}
                    className="w-full px-3.5 py-2.5 bg-linen-50/60 border border-linen-200 rounded-xl text-ink-900 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 resize-none transition-all"
                  />
                </div>
              </div>

              <div className="mt-6 space-y-3">
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedMilestone(null)}
                    className="flex-1 bg-linen-100 hover:bg-linen-200/80 text-ink-700 font-semibold py-3 px-4 rounded-full transition-colors text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAchievement}
                    disabled={!achievementDate}
                    className="flex-1 bg-primary-600 hover:bg-primary-700 disabled:bg-linen-300 text-white font-semibold py-3 px-4 rounded-full shadow-warm disabled:shadow-none transition-all disabled:cursor-not-allowed text-sm"
                  >
                    Save
                  </button>
                </div>
                {/* Delete button only for existing achievements */}
                {isAchieved(selectedMilestone.id) && (
                  <button
                    type="button"
                    onClick={() => {
                      const achievement = getAchievement(selectedMilestone.id);
                      if (achievement && confirm(`Unmark "${selectedMilestone.title}"?`)) {
                        deleteAchievement(achievement.id);
                        setSelectedMilestone(null);
                      }
                    }}
                    className="w-full bg-primary-50 hover:bg-primary-100 text-primary-700 font-semibold py-2.5 px-4 rounded-full transition-colors text-sm"
                  >
                    Unmark Milestone
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
