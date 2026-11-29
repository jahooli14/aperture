-- Keep the audio of voice notes, and the walk episode.
--
-- 1. memories.audio_path: the object path of the recording in the private
--    `voice` bucket ("<user_id>/<file>"). NULL for typed notes and for every
--    note from before this. Recorded at voice quality (24 kbps opus),
--    ~180 KB a minute. Read through short-lived signed URLs only.
-- 2. walk_episodes: one ~3 minute two-voice episode per spark, made on
--    demand or by the cron (api/_lib/walk-episode.ts), audio in the same
--    private bucket under "<user_id>/walk/". The last 7 are kept.
--
-- Until this runs: notes save with no audio (the attach call answers
-- available: false), and the walk episode button hides.

ALTER TABLE memories ADD COLUMN IF NOT EXISTS audio_path TEXT;

CREATE TABLE IF NOT EXISTS walk_episodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  spark_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('making', 'ready', 'failed')),
  audio_path TEXT,
  seconds INTEGER,
  carry TEXT,
  script JSONB,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_walk_episodes_user_created ON walk_episodes(user_id, created_at DESC);

ALTER TABLE walk_episodes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_only ON walk_episodes;
CREATE POLICY owner_only ON walk_episodes FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Private: nothing in it is reachable without a signed URL from the API.
INSERT INTO storage.buckets (id, name, public) VALUES ('voice', 'voice', false)
ON CONFLICT (id) DO NOTHING;
