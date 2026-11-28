-- RSS is cut (Taste redesign). Feeds are gone, and so is everything they
-- brought in that was never acted on.
--
-- Deleted:
--   - every feed subscription (rss_feeds)
--   - reading_queue rows tagged 'rss' that are still unread, have no verdict
--     (resonance), were never pinned and carry no highlights.
-- Kept: anything voted good or not-for-me, anything opened, saved or pinned
-- (status other than 'unread'), anything with a highlight, and every row
-- without the 'rss' tag (those were saved by hand).
--
-- Safe to run more than once. Run by hand; the deploy does not run it.

DELETE FROM reading_queue q
WHERE 'rss' = ANY (COALESCE(q.tags, ARRAY[]::text[]))
  AND q.status = 'unread'
  AND q.resonance IS NULL
  AND q.pinned_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM article_highlights h WHERE h.article_id = q.id);

DELETE FROM rss_feeds;
