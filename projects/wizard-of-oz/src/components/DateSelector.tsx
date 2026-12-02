import { Calendar, RotateCcw } from 'lucide-react';

interface DateSelectorProps {
  customDate: string;
  today: string;
  minDate: string;
  onDateChange: (date: string) => void;
}

export function DateSelector({ customDate, today, minDate, onDateChange }: DateSelectorProps) {
  return (
    <div className="mb-6">
      <div className="p-4 bg-linen-50 rounded-2xl border border-linen-200/80 shadow-soft">
        <div className="flex items-center space-x-2 mb-3">
          <Calendar className="w-5 h-5 text-primary-600" />
          <label className="text-sm font-semibold text-ink-900">
            Photo Date
          </label>
          {customDate && (
            <button
              type="button"
              onClick={() => onDateChange('')}
              className="ml-auto p-1.5 rounded-full text-ink-400 hover:text-ink-900 hover:bg-linen-100 transition-colors"
              title="Reset to today"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>

        <input
          type="date"
          value={customDate || today}
          onChange={(e) => onDateChange(e.target.value)}
          min={minDate}
          max={today}
          className="w-full px-3.5 py-2.5 border border-linen-200 bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400 text-ink-900 transition-all text-base"
        />

        <div className="mt-2 flex items-start space-x-1.5">
          <p className="text-xs text-ink-500">
            {customDate
              ? `📆 Backdating to ${new Date(customDate + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`
              : '📸 Uploading for today'
            }
          </p>
        </div>
      </div>
    </div>
  );
}
