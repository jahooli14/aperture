-- Which of the four forms the daily item is (api/_lib/take-form.ts):
-- a thought experiment, a constraint to try, a fact, or an idea only they'd
-- make. Shown as a small label on the card. Until this runs, inserts and the
-- `today` read fall back without it.
alter table sparks add column if not exists form text;
alter table sparks drop constraint if exists sparks_form_check;
alter table sparks add constraint sparks_form_check
  check (form is null or form in ('thought_experiment', 'constraint', 'fact', 'idea'));
