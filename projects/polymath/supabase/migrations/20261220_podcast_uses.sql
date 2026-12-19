-- How often each note, list item or project has been used to make a podcast
-- episode, and when last (api/_lib/venn-graph.ts). Picks the trigger note and
-- keeps anything from being the subject twice. Never shown. The app works
-- without it (it reads the last episodes' stored recipes instead).
CREATE TABLE IF NOT EXISTS podcast_uses (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('memory', 'list_item', 'project')),
  item_id UUID NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0,
  last_used_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, kind, item_id)
);

ALTER TABLE podcast_uses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS owner_only ON podcast_uses;
CREATE POLICY owner_only ON podcast_uses FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
