-- Venn Podcast Studio episodes: on-demand, two-voice audio episodes
-- tailored to the intersection of a user's projects, notes, reading, and taste.
--
-- Audio lives in the private `voice` bucket under "<user_id>/venn/<id>.wav".
-- The last 12 episodes keep their audio in storage; older episodes keep their
-- title, threads, summary, carry experiment, and script forever with audio_path = NULL.

CREATE TABLE IF NOT EXISTS venn_episodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('venn', 'project', 'weekly', 'custom')),
  length TEXT NOT NULL DEFAULT 'quick' CHECK (length IN ('quick', 'deep')),
  status TEXT NOT NULL CHECK (status IN ('making', 'ready', 'failed')),
  stage TEXT,
  title TEXT,
  summary TEXT,
  threads JSONB NOT NULL DEFAULT '[]'::jsonb,
  outside_lens TEXT,
  carry TEXT,
  project_id UUID,
  prompt TEXT,
  audio_path TEXT,
  seconds INTEGER,
  script JSONB,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_venn_episodes_user_created
  ON venn_episodes(user_id, created_at DESC);

ALTER TABLE venn_episodes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS owner_only ON venn_episodes;
CREATE POLICY owner_only ON venn_episodes FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
