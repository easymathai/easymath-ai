-- Syllabus chapter reads.
-- NOT APPLIED. Do not run this against the live database for the preview.
-- The database is shared with production. This file is here so the same
-- rule can be applied when the website lock is released.
--
-- Until it is applied, a direct read of public.learn_chapters with the
-- public API key can still return lesson text. The website does not do
-- that for a locked chapter: the chapter page loads a lesson only after
-- the access check, and it does not send the lesson when the check fails.
--
-- After this policy, anon and signed-in free students can read only the
-- first chapter of each board and grade (textbook order, 15 Dec 2026).
-- An active Pro plan can read every chapter. Owner accounts are allowed
-- in the app. The app also keeps a bundled copy of lessons.

create or replace function public.learn_chapter_is_free_preview(
  p_curriculum text,
  p_grade smallint,
  p_chapter_slug text
)
returns boolean
language sql
immutable
as $$
  select (p_curriculum, p_grade, p_chapter_slug) in (
    ('cbse', 6::smallint, 'patterns-in-mathematics'),
    ('cbse', 7::smallint, 'large-numbers-around-us'),
    ('cbse', 8::smallint, 'a-square-and-a-cube'),
    ('cbse', 9::smallint, 'orienting-yourself-the-use-of-coordinates'),
    ('cbse', 10::smallint, 'real-numbers'),
    ('cbse', 11::smallint, 'sets'),
    ('cbse', 12::smallint, 'relations-and-functions'),
    ('kerala', 6::smallint, 'angles'),
    ('kerala', 7::smallint, 'parallel-lines'),
    ('kerala', 8::smallint, 'squares'),
    ('kerala', 9::smallint, 'pairs-of-equations'),
    ('kerala', 10::smallint, 'arithmetic-sequences'),
    ('kerala', 11::smallint, 'sets'),
    ('kerala', 12::smallint, 'relations-and-functions')
  );
$$;

create or replace function public.is_active_pro_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and plan = 'pro'
      and (plan_expires_at is null or plan_expires_at > timezone('utc', now()))
  );
$$;

revoke all on function public.learn_chapter_is_free_preview(text, smallint, text) from public;
grant execute on function public.learn_chapter_is_free_preview(text, smallint, text) to anon, authenticated;

revoke all on function public.is_active_pro_user() from public;
grant execute on function public.is_active_pro_user() to anon, authenticated;

drop policy if exists "Anyone can read lessons" on public.learn_chapters;
drop policy if exists "Read free preview or Pro lessons" on public.learn_chapters;

create policy "Read free preview or Pro lessons"
  on public.learn_chapters
  for select
  to anon, authenticated
  using (
    public.learn_chapter_is_free_preview(curriculum, grade, chapter_slug)
    or public.is_active_pro_user()
  );
