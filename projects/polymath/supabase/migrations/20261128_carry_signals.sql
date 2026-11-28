-- What people do with the one thing to carry (api/_lib/carry-signal.ts).
-- Replaces the bedtime page's learning: prompt_type_scores is now keyed by the
-- four forms of the daily item (thought_experiment, constraint, fact, idea)
-- instead of the four bedtime types. Until this runs, writes fall back quietly.

alter table prompt_type_scores drop constraint if exists prompt_type_scores_prompt_type_check;
alter table prompt_type_scores add constraint prompt_type_scores_prompt_type_check
  check (prompt_type in (
    'connection', 'divergent', 'revisit', 'transform',
    'thought_experiment', 'constraint', 'fact', 'idea'
  ));

-- "That landed" (a breakthrough) and "it showed up while I was out".
alter table sparks add column if not exists landed_at timestamptz;
alter table sparks add column if not exists showed_up_at timestamptz;
