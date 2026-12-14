-- EasyMath Ai: Malayalam lessons for Kerala Std IX and X
-- Applied to project lybfjdfgjwwdycubxwcx as migration "add_learn_chapters_malayalam".
-- Additive only. RLS and grants on learn_chapters are unchanged (public read).
alter table public.learn_chapters add column if not exists content_ml jsonb;
alter table public.learn_chapters add column if not exists ml_model text;
alter table public.learn_chapters add column if not exists ml_generated_at timestamptz;
