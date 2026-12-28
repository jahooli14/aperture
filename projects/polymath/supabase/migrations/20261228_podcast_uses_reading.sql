-- Allow reading_queue articles (voted 'good') to participate in podcast_uses
-- tracking alongside memories, list_items, and projects.
ALTER TABLE podcast_uses DROP CONSTRAINT IF EXISTS podcast_uses_kind_check;
ALTER TABLE podcast_uses
  ADD CONSTRAINT podcast_uses_kind_check
  CHECK (kind IN ('memory', 'list_item', 'project', 'reading'));
