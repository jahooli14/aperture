-- What each podcast episode was built from, picked in code
-- (api/_lib/venn-recipe.ts): the project, its open problem, one far thing
-- from their world, the outside field and the format. Read back so the next
-- episode rotates away from them. The app works without it.
ALTER TABLE venn_episodes ADD COLUMN IF NOT EXISTS recipe JSONB;
