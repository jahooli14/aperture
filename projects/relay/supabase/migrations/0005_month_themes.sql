-- Optional per-month theme and title for a story's calendar / doors view.
--
-- Every month automatically picks a seasonal theme (December = advent,
-- Jan–Feb = winter, Mar–May = spring, Jun–Aug = summer, Sep–Nov = autumn).
-- Writers can optionally name a month ("The Winter Chapter") or pick a
-- different theme; leaving both blank removes the row and falls back to
-- the seasonal default.

create table if not exists relay.story_months (
  story_id   uuid not null references relay.stories(id) on delete cascade,
  month_key  text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  title      text check (char_length(title) <= 80),
  theme      text check (theme in ('advent', 'winter', 'spring', 'summer', 'autumn', 'classic')),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (story_id, month_key)
);

alter table relay.story_months enable row level security;

drop policy if exists story_months_read on relay.story_months;
create policy story_months_read on relay.story_months for select to authenticated
  using (relay.is_member(story_id));

grant select on relay.story_months to authenticated;
grant all on relay.story_months to service_role;
