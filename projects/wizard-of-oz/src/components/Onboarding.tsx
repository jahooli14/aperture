import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronRight, Camera, Eye, Shield, X, Baby } from 'lucide-react';
import { useSettingsStore } from '../stores/useSettingsStore';
import { getTodayLocalDateString } from '../lib/dateUtils';
import { PupilsLogo } from './PupilsLogo';

interface OnboardingProps {
  onComplete: () => void;
}

const screens = [
  {
    id: 'welcome',
    icon: Camera,
    iconColor: 'text-primary-600',
    iconBg: 'bg-primary-50 border border-primary-200/70',
    title: 'Welcome to Pupils',
    subtitle: 'Watch Your Baby Grow',
    description:
      "Capture one photo each day and create a magical timelapse of your baby's first year. Our app automatically aligns photos for a smooth, professional result.",
    features: [
      '📸 One photo per day',
      '✨ Automatic face alignment',
      '🎬 Beautiful timelapse videos',
    ],
  },
  {
    id: 'baby-profile',
    icon: Baby,
    iconColor: 'text-gold-600',
    iconBg: 'bg-gold-50 border border-gold-200/80',
    title: 'Who are we watching grow?',
    subtitle: 'Optional — you can change this anytime',
    description:
      "Adding your baby's name and birthdate personalizes your timeline, unlocks age labels & milestones, and tunes face framing as they grow.",
    features: [] as string[],
  },
  {
    id: 'privacy',
    icon: Shield,
    iconColor: 'text-sage-600',
    iconBg: 'bg-sage-50 border border-sage-200/80',
    title: 'Your Privacy Matters',
    subtitle: 'Safe & Secure',
    description:
      "Your baby's photos are precious. We take security seriously with private storage and optional passcode protection.",
    features: [
      '🔒 Private by default',
      '👤 Only you (and invited partners) can view',
      '🚫 Never shared or sold',
    ],
  },
  {
    id: 'features',
    icon: Eye,
    iconColor: 'text-primary-700',
    iconBg: 'bg-linen-100 border border-linen-200',
    title: 'Key Features',
    subtitle: 'Getting Started',
    description: 'Everything you need to create beautiful daily memories of your growing baby.',
    features: [
      '📅 Backdate photos — never miss a day',
      '🔍 Smart eye detection & alignment',
      '📱 Install on your home screen for quick capture',
    ],
  },
];

export function Onboarding({ onComplete }: OnboardingProps) {
  const { settings, updateBabyProfile } = useSettingsStore();
  const [currentScreen, setCurrentScreen] = useState(0);
  const [direction, setDirection] = useState(1);
  const [babyName, setBabyName] = useState(settings?.baby_name ?? '');
  const [babyBirthdate, setBabyBirthdate] = useState(settings?.baby_birthdate ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  const today = getTodayLocalDateString();
  const screen = screens[currentScreen];
  const Icon = screen.icon;
  const isProfileStep = screen.id === 'baby-profile';

  const persistProfileIfEntered = async () => {
    const trimmedName = babyName.trim();
    const trimmedDate = babyBirthdate.trim();
    if ((!trimmedName && !trimmedDate) || profileSaved) return;
    setSavingProfile(true);
    try {
      await updateBabyProfile(trimmedName || null, trimmedDate || null);
      setProfileSaved(true);
    } catch {
      // Non-blocking — parent can always set this later in Privacy & Settings.
    } finally {
      setSavingProfile(false);
    }
  };

  const handleNext = async () => {
    if (isProfileStep) {
      await persistProfileIfEntered();
    }

    if (currentScreen < screens.length - 1) {
      setDirection(1);
      setCurrentScreen(currentScreen + 1);
    } else {
      await persistProfileIfEntered();
      onComplete();
    }
  };

  const handleSkipProfile = () => {
    setDirection(1);
    setCurrentScreen(currentScreen + 1);
  };

  const handleSkip = () => {
    onComplete();
  };

  const handleDotClick = (index: number) => {
    setDirection(index > currentScreen ? 1 : -1);
    setCurrentScreen(index);
  };

  const slideVariants = {
    enter: (dir: number) => ({
      x: dir > 0 ? '100%' : '-100%',
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) => ({
      x: dir > 0 ? '-100%' : '100%',
      opacity: 0,
    }),
  };

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-b from-linen-50 via-[#FBF5EC] to-linen-100 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center px-4 py-8 sm:p-6">
        <div className="relative w-full max-w-md bg-white rounded-3xl border border-linen-200/80 shadow-elevated px-6 py-8 sm:px-9 sm:py-10 flex flex-col items-center">
          {/* Skip Button */}
          <div className="absolute top-4 right-4 z-10">
            <motion.button
              type="button"
              onClick={handleSkip}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className="flex items-center justify-center min-w-[44px] min-h-[44px] text-ink-400 hover:text-ink-700 active:text-ink-900 transition-colors rounded-full hover:bg-linen-100 active:bg-linen-200"
              aria-label="Skip onboarding"
            >
              <X className="w-5 h-5" />
            </motion.button>
          </div>

          {/* Icon */}
          <motion.div
            key={`icon-${currentScreen}`}
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }}
            className={
              screen.id === 'welcome'
                ? 'mb-6 shrink-0'
                : `w-20 h-20 ${screen.iconBg} rounded-full flex items-center justify-center mb-6 shrink-0 shadow-soft`
            }
          >
            {screen.id === 'welcome' ? (
              <PupilsLogo size={76} className="rounded-2xl shadow-card" />
            ) : (
              <Icon className={`w-9 h-9 ${screen.iconColor}`} />
            )}
          </motion.div>

          {/* Animated Content */}
          <div className="w-full overflow-hidden mb-6">
            <AnimatePresence initial={false} custom={direction} mode="wait">
              <motion.div
                key={currentScreen}
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                className="w-full text-center"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary-600 mb-2">
                  {screen.subtitle}
                </p>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink-900 mb-3 tracking-tight">
                  {screen.title}
                </h1>
                <p className="text-ink-500 mb-6 leading-relaxed text-sm sm:text-[15px]">
                  {screen.description}
                </p>

                {isProfileStep ? (
                  <div className="space-y-4 text-left bg-linen-50/80 border border-linen-200/80 rounded-2xl p-4 sm:p-5">
                    <div>
                      <label
                        htmlFor="onboarding-baby-name"
                        className="block text-sm font-medium text-ink-700 mb-1.5"
                      >
                        Baby's Name
                      </label>
                      <input
                        id="onboarding-baby-name"
                        type="text"
                        value={babyName}
                        onChange={(e) => {
                          setBabyName(e.target.value);
                          setProfileSaved(false);
                        }}
                        placeholder="e.g. Mia, Leo…"
                        maxLength={60}
                        className="w-full px-3.5 py-2.5 bg-white border border-linen-200 rounded-xl focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-200 text-base text-ink-900 placeholder:text-ink-400 transition-all"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="onboarding-baby-birthdate"
                        className="block text-sm font-medium text-ink-700 mb-1.5"
                      >
                        Baby's Birthdate
                      </label>
                      <input
                        id="onboarding-baby-birthdate"
                        type="date"
                        value={babyBirthdate}
                        max={today}
                        onChange={(e) => {
                          setBabyBirthdate(e.target.value);
                          setProfileSaved(false);
                        }}
                        className="w-full px-3.5 py-2.5 bg-white border border-linen-200 rounded-xl focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-200 text-base text-ink-900 tabular-nums transition-all"
                      />
                      <p className="text-xs text-ink-400 mt-1.5">
                        Used for age labels, milestones, and age-based framing.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {screen.features.map((feature, index) => (
                      <motion.div
                        key={feature}
                        initial={{ opacity: 0, x: -16 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.08 + 0.15 }}
                        className="flex items-center gap-3 text-left bg-linen-50/75 border border-linen-200/70 rounded-2xl px-4 py-3"
                      >
                        <p className="text-sm sm:text-[15px] text-ink-700 font-medium">{feature}</p>
                      </motion.div>
                    ))}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Dots Indicator */}
          <div className="flex gap-1 mb-6">
            {screens.map((s, index) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleDotClick(index)}
                className="group p-2.5"
                aria-label={`Go to screen ${index + 1}`}
              >
                <motion.div
                  animate={{
                    width: currentScreen === index ? 28 : 8,
                    backgroundColor:
                      currentScreen === index ? '#B0522B' : '#D8CBB8',
                  }}
                  transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  className="h-2 rounded-full group-hover:bg-primary-300"
                />
              </button>
            ))}
          </div>

          {/* Next / Get Started Button */}
          <motion.button
            type="button"
            onClick={handleNext}
            disabled={savingProfile}
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 400, damping: 20 }}
            className="w-full bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white font-semibold py-3.5 px-6 rounded-xl transition-colors shadow-warm flex items-center justify-center gap-2 min-h-[52px] disabled:opacity-60"
          >
            <span>
              {savingProfile
                ? 'Saving…'
                : currentScreen === screens.length - 1
                  ? 'Get Started'
                  : isProfileStep && (babyName.trim() || babyBirthdate)
                    ? 'Save & Continue'
                    : 'Next'}
            </span>
            <ChevronRight className="w-5 h-5" />
          </motion.button>

          {isProfileStep && (
            <button
              type="button"
              onClick={handleSkipProfile}
              className="mt-3 text-sm text-ink-500 hover:text-ink-900 py-2 px-4 transition-colors"
            >
              Set this up later
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
