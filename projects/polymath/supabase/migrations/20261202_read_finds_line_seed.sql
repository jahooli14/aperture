-- "Find me something to read" can now start from a line in the picture of
-- you (portrait.ts), not only a note, project or list item. Until this runs,
-- such a find is stored as a 'note' seed and still works.

ALTER TABLE read_finds DROP CONSTRAINT IF EXISTS read_finds_seed_kind_check;
ALTER TABLE read_finds ADD CONSTRAINT read_finds_seed_kind_check
  CHECK (seed_kind IN ('line', 'note', 'project', 'list'));
