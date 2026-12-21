-- Yojna Setu (SetuGrid) Supabase Schema
-- Run in the Supabase SQL Editor or via `supabase db push`.

create extension if not exists pgcrypto;

-- 1. Core schemes directory (seeded + live discovered entries)
create table if not exists public.schemes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  state text not null,
  category text not null,
  eligibility text,
  benefits text,
  documents_required text[] not null default '{}',
  official_url text,
  keywords text[] not null default '{}', -- English + Hinglish search terms
  source_type text not null default 'seed' check (source_type in ('seed', 'live_discovered')),
  last_updated timestamptz not null default now(),
  search_vector tsvector
);

-- Keep full-text search vector updated using the 'simple' config so both
-- English and Hinglish terms are indexed without aggressive stemming.
create or replace function public.update_schemes_search_vector()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.search_vector :=
    setweight(to_tsvector('simple', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('simple', array_to_string(coalesce(new.keywords, '{}'), ' ')), 'A') ||
    setweight(to_tsvector('simple', coalesce(new.category, '') || ' ' || coalesce(new.state, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(new.benefits, '') || ' ' || coalesce(new.eligibility, '')), 'C');
  return new;
end;
$$;

drop trigger if exists schemes_search_vector_trigger on public.schemes;
create trigger schemes_search_vector_trigger
  before insert or update of title, state, category, eligibility, benefits, keywords
  on public.schemes
  for each row
  execute function public.update_schemes_search_vector();

-- Indexes for full-text search, keyword array matching, and filtering
create index if not exists schemes_search_vector_idx
  on public.schemes using gin (search_vector);

create index if not exists schemes_keywords_idx
  on public.schemes using gin (keywords);

create index if not exists schemes_state_category_idx
  on public.schemes (state, category);

create index if not exists schemes_last_updated_idx
  on public.schemes (last_updated desc);

-- Row Level Security: public read-only (writes reserved for service_role)
alter table public.schemes enable row level security;

drop policy if exists "Public read access for schemes" on public.schemes;
create policy "Public read access for schemes"
  on public.schemes
  for select
  to anon, authenticated
  using (true);

-- 2. Live scheme updates feed
create table if not exists public.scheme_updates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  summary text,
  official_url text not null unique,
  source text,
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists scheme_updates_published_at_idx
  on public.scheme_updates (published_at desc nulls last, created_at desc);

-- Row Level Security: public read-only (writes reserved for service_role)
alter table public.scheme_updates enable row level security;

drop policy if exists "Public read access for scheme_updates" on public.scheme_updates;
create policy "Public read access for scheme_updates"
  on public.scheme_updates
  for select
  to anon, authenticated
  using (true);
