-- The pick-up push on a day of their choosing (shift workers sleep through
-- Saturday mornings). 0 = Sunday … 6 = Saturday, as JavaScript's getDay().
ALTER TABLE weekend_nudge_settings
  ADD COLUMN IF NOT EXISTS send_day SMALLINT NOT NULL DEFAULT 6 CHECK (send_day BETWEEN 0 AND 6);
