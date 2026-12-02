import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Lock, AlertCircle, Delete } from 'lucide-react';
import { PupilsLogo } from './PupilsLogo';

interface PasscodeLockProps {
  onUnlock: () => void;
  expectedPasscode: string;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
] as const;

export function PasscodeLock({ onUnlock, expectedPasscode }: PasscodeLockProps) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState(false);

  const targetLength = Math.max(4, expectedPasscode.length);

  const verifyCode = useCallback(
    (code: string) => {
      if (code === expectedPasscode) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => {
          setPasscode('');
        }, 300);
        setTimeout(() => setError(false), 2000);
      }
    },
    [expectedPasscode, onUnlock]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      setPasscode((prev) => {
        if (prev.length >= targetLength) return prev;
        const next = prev + digit;
        if (next.length === expectedPasscode.length) {
          setTimeout(() => verifyCode(next), 80);
        }
        return next;
      });
    },
    [expectedPasscode.length, targetLength, verifyCode]
  );

  const handleDelete = useCallback(() => {
    setPasscode((prev) => prev.slice(0, -1));
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode) return;
    verifyCode(passcode);
  };

  // Support physical keyboard entry alongside the tactile keypad
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleDelete();
      } else if (e.key === 'Enter' && passcode.length > 0) {
        verifyCode(passcode);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDigit, handleDelete, passcode, verifyCode]);

  return (
    <div className="fixed inset-0 z-50 bg-linen-50 flex items-center justify-center p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="w-full max-w-sm my-auto py-6 flex flex-col items-center"
      >
        {/* Lock Icon */}
        <motion.div
          animate={error ? { x: [0, -10, 10, -10, 10, 0] } : {}}
          transition={{ duration: 0.4 }}
          className="flex justify-center mb-5"
        >
          {error ? (
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center border bg-red-50 border-red-200 transition-colors shadow-soft">
              <Lock className="w-7 h-7 text-red-600" />
            </div>
          ) : (
            <PupilsLogo size={64} className="rounded-2xl shadow-card" />
          )}
        </motion.div>

        {/* Title */}
        <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ink-900 text-center mb-1.5 tracking-tight">
          Enter Passcode
        </h2>
        <p className="text-ink-500 text-sm text-center mb-7">
          Enter your passcode to unlock Pupils
        </p>

        {/* Passcode Dots */}
        <form onSubmit={handleSubmit} className="w-full flex flex-col items-center">
          <motion.div
            animate={error ? { x: [0, -8, 8, -6, 6, 0] } : {}}
            transition={{ duration: 0.35 }}
            className="flex items-center justify-center gap-3.5 mb-3"
            aria-label={`Passcode: ${passcode.length} of ${targetLength} digits entered`}
          >
            {Array.from({ length: targetLength }).map((_, idx) => {
              const filled = idx < passcode.length;
              return (
                <span
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full border-2 transition-all duration-150 ${
                    error
                      ? 'bg-red-500 border-red-500 scale-110'
                      : filled
                        ? 'bg-primary-600 border-primary-600 scale-110 shadow-sm'
                        : 'bg-white border-linen-300'
                  }`}
                />
              );
            })}
          </motion.div>

          {/* Error Slot (fixed height to prevent layout jump) */}
          <div className="h-6 mb-5 flex items-center justify-center">
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center justify-center gap-1.5 text-red-600 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4" />
                <span>Incorrect passcode</span>
              </motion.div>
            )}
          </div>

          {/* Tactile Circular Keypad */}
          <div className="grid grid-cols-3 gap-4 sm:gap-5 mb-7">
            {KEYPAD_ROWS.flat().map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigit(digit)}
                style={{ touchAction: 'manipulation' }}
                className="w-[70px] h-[70px] sm:w-[74px] sm:h-[74px] rounded-full bg-white border border-linen-200 shadow-soft hover:bg-linen-100 active:scale-95 active:bg-linen-200/70 transition-all flex items-center justify-center text-2xl font-medium text-ink-900 tabular-nums select-none"
              >
                {digit}
              </button>
            ))}

            {/* Bottom row: empty spacer, 0, backspace */}
            <div className="w-[70px] h-[70px] sm:w-[74px] sm:h-[74px]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => handleDigit('0')}
              style={{ touchAction: 'manipulation' }}
              className="w-[70px] h-[70px] sm:w-[74px] sm:h-[74px] rounded-full bg-white border border-linen-200 shadow-soft hover:bg-linen-100 active:scale-95 active:bg-linen-200/70 transition-all flex items-center justify-center text-2xl font-medium text-ink-900 tabular-nums select-none"
            >
              0
            </button>

            <button
              type="button"
              onClick={handleDelete}
              disabled={passcode.length === 0}
              aria-label="Delete last digit"
              style={{ touchAction: 'manipulation' }}
              className="w-[70px] h-[70px] sm:w-[74px] sm:h-[74px] rounded-full bg-linen-100/80 border border-linen-200/80 hover:bg-linen-200/70 active:scale-95 disabled:opacity-40 disabled:active:scale-100 transition-all flex items-center justify-center text-ink-700 select-none"
            >
              <Delete className="w-6 h-6" />
            </button>
          </div>
        </form>

        {/* Helper Text */}
        <p className="text-xs text-ink-400 text-center">
          Passcode is stored locally on your device
        </p>
      </motion.div>
    </div>
  );
}
