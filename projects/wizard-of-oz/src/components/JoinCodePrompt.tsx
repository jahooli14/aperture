import { useState } from 'react';
import { motion } from 'framer-motion';
import { Users, ArrowRight } from 'lucide-react';
import { useSettingsStore } from '../stores/useSettingsStore';
import { usePhotoStore } from '../stores/usePhotoStore';

interface JoinCodePromptProps {
  onComplete: () => void;
}

export function JoinCodePrompt({ onComplete }: JoinCodePromptProps) {
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const { joinWithCode } = useSettingsStore();
  const { fetchPhotos } = usePhotoStore();

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;

    setJoining(true);
    setError('');

    try {
      await joinWithCode(joinCode.trim());
      // Refresh photos to show shared photos
      await fetchPhotos();
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join with code');
      setJoining(false);
    }
  };

  const handleSkip = () => {
    onComplete();
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-gradient-to-b from-linen-50 via-[#FBF5EC] to-linen-100">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="w-full max-w-md"
      >
        <div className="bg-white rounded-3xl border border-linen-200/80 shadow-elevated p-7 sm:p-9">
          <div className="text-center mb-7">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-50 border border-primary-200/70 rounded-full mb-4 shadow-soft">
              <Users className="w-7 h-7 text-primary-600" />
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ink-900 mb-2 tracking-tight">
              Join a Shared Album?
            </h2>
            <p className="text-ink-500 text-sm sm:text-[15px] leading-relaxed">
              If your partner shared an invite code, enter it below to access shared photos
            </p>
          </div>

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label htmlFor="joinCode" className="block text-sm font-medium text-ink-700 mb-2">
                6-Digit Invite Code
              </label>
              <input
                id="joinCode"
                type="text"
                inputMode="numeric"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                className="w-full px-4 py-3.5 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-200 text-center text-2xl tracking-[0.3em] font-mono tabular-nums text-ink-900 placeholder:text-ink-400/60 transition-all"
              />
            </div>

            {error && (
              <div className="p-3.5 bg-red-50/90 border border-red-200 rounded-xl text-red-700 text-sm">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={joining || joinCode.length !== 6}
              className="w-full bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none text-white font-semibold py-3.5 px-4 rounded-xl shadow-warm transition-all flex items-center justify-center gap-2 min-h-[48px]"
            >
              {joining ? (
                'Joining...'
              ) : (
                <>
                  Join Album
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSkip}
              className="w-full text-ink-500 hover:text-ink-900 py-2.5 text-sm font-medium transition-colors min-h-[44px]"
            >
              Skip for now
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-linen-200/80">
            <p className="text-xs text-ink-400 text-center leading-relaxed">
              You can also generate your own invite code in Privacy Settings to share with your partner
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
