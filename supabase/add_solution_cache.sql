-- EasyMath Ai — solution cache for repeated syllabus / textbook / practice questions
-- Run once in the Supabase SQL Editor. Safe to re-run.
-- NOT applied automatically. Until it is applied, /api/solve and
-- /api/practice-solution fail open (log a warning and call OpenAI).
--
-- Only the server (service_role / secret key) can read or write this table.
-- cache_key is a SHA-256 hash of the normalized question plus level, math
-- format, language, source, and grade. No student identity is stored.

create table if not exists public.solution_cache (
  cache_key text primary key
    check (char_length(cache_key) = 64),
  question_normalized text not null
    check (char_length(question_normalized) <= 2000),
  level text not null
    check (level in ('primary', 'middle', 'high', 'advanced')),
  math_format text not null default 'plain'
    check (math_format in ('plain', 'latex')),
  language text not null default 'en'
    check (char_length(language) <= 16),
  source text not null default 'text'
    check (source in ('text', 'photo', 'practice')),
  options jsonb not null default '{}'::jsonb,
  solution text not null
    check (char_length(solution) <= 20000),
  hit_count integer not null default 0
    check (hit_count >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz not null
);

create index if not exists solution_cache_expires_at_idx
  on public.solution_cache (expires_at);

alter table public.solution_cache enable row level security;

revoke all on table public.solution_cache from public;
revoke all on table public.solution_cache from anon;
revoke all on table public.solution_cache from authenticated;

grant select, insert, update, delete on table public.solution_cache to service_role;

-- No anon/authenticated policies: only the server (service role) reads or writes.
