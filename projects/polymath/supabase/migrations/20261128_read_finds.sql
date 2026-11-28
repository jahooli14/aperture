-- "Find me something to read" (api/_lib/read-find-routes.ts).
--
-- One article offered on demand, picked from one thing the owner said, is
-- making or keeps on a list. Kept so a seed isn't reused straight away and
-- so "not useful" is handed to the next search. Never corpus: nothing here
-- is the owner's words, no embedding, no fragment. Saving one files its
-- link in the reading queue, where it counts for nothing until voted "good".

CREATE TABLE IF NOT EXISTS read_finds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  seed_kind TEXT NOT NULL CHECK (seed_kind IN ('note', 'project', 'list')),
  seed_text TEXT NOT NULL,
  title TEXT NOT NULL,
  why TEXT NOT NULL,
  url TEXT NOT NULL,
  verdict TEXT CHECK (verdict IN ('saved', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_read_finds_user ON read_finds(user_id, created_at DESC);

ALTER TABLE read_finds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS owner_only ON read_finds;
CREATE POLICY owner_only ON read_finds FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
