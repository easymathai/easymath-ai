-- EasyMath Ai — Learn (syllabus) section
-- Applied to project lybfjdfgjwwdycubxwcx as migration "add_learn_syllabus".
-- Safe to re-run.
--
-- learn_chapters: one saved, AI-written lesson per chapter, shared by every
--   student. Public read; only the server/owner script (Secret key) writes.
-- learn_progress: one summary row per signed-in student per chapter.
-- learn_attempts: every practice answer and chapter test a signed-in
--   student submits (questions tried, correct/wrong, date).

create table if not exists public.learn_chapters (
  curriculum text not null check (curriculum in ('cbse', 'kerala')),
  grade smallint not null check (grade between 1 and 12),
  chapter_slug text not null check (char_length(chapter_slug) between 1 and 120),
  title text not null check (char_length(title) between 1 and 200),
  content jsonb not null,
  model text,
  generated_at timestamptz not null default timezone('utc', now()),
  primary key (curriculum, grade, chapter_slug)
);

alter table public.learn_chapters enable row level security;

revoke all on table public.learn_chapters from public;
revoke all on table public.learn_chapters from anon;
revoke all on table public.learn_chapters from authenticated;
grant select on table public.learn_chapters to anon, authenticated;

drop policy if exists "Anyone can read lessons" on public.learn_chapters;
create policy "Anyone can read lessons"
  on public.learn_chapters
  for select
  to anon, authenticated
  using (true);

create table if not exists public.learn_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  curriculum text not null check (curriculum in ('cbse', 'kerala')),
  grade smallint not null check (grade between 1 and 12),
  chapter_slug text not null check (char_length(chapter_slug) between 1 and 120),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  practice_attempted integer not null default 0 check (practice_attempted >= 0),
  practice_correct integer not null default 0 check (practice_correct >= 0),
  test_attempts integer not null default 0 check (test_attempts >= 0),
  best_test_percent smallint check (best_test_percent between 0 and 100),
  last_test_percent smallint check (last_test_percent between 0 and 100),
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, curriculum, grade, chapter_slug)
);

alter table public.learn_progress enable row level security;

revoke all on table public.learn_progress from public;
revoke all on table public.learn_progress from anon;
revoke all on table public.learn_progress from authenticated;
grant select, insert, update on table public.learn_progress to authenticated;

drop policy if exists "Students read their own learn progress" on public.learn_progress;
create policy "Students read their own learn progress"
  on public.learn_progress for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Students add their own learn progress" on public.learn_progress;
create policy "Students add their own learn progress"
  on public.learn_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Students update their own learn progress" on public.learn_progress;
create policy "Students update their own learn progress"
  on public.learn_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table if not exists public.learn_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  curriculum text not null check (curriculum in ('cbse', 'kerala')),
  grade smallint not null check (grade between 1 and 12),
  chapter_slug text not null check (char_length(chapter_slug) between 1 and 120),
  kind text not null check (kind in ('practice', 'test')),
  questions smallint not null check (questions between 1 and 50),
  correct smallint not null check (correct >= 0 and correct <= questions),
  details jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists learn_attempts_user_chapter_idx
  on public.learn_attempts (user_id, curriculum, grade, chapter_slug, created_at desc);

alter table public.learn_attempts enable row level security;

revoke all on table public.learn_attempts from public;
revoke all on table public.learn_attempts from anon;
revoke all on table public.learn_attempts from authenticated;
grant select, insert on table public.learn_attempts to authenticated;

drop policy if exists "Students read their own learn attempts" on public.learn_attempts;
create policy "Students read their own learn attempts"
  on public.learn_attempts for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Students add their own learn attempts" on public.learn_attempts;
create policy "Students add their own learn attempts"
  on public.learn_attempts for insert to authenticated
  with check ((select auth.uid()) = user_id);
