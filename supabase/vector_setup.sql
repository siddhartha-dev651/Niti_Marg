-- NitiMarg pgvector Setup for Hindi / Hinglish Semantic Scheme Search
-- Run in the Supabase SQL Editor or via `supabase db push`.
-- Uses intfloat/multilingual-e5-small (384-dimensional embeddings).

create extension if not exists vector;

-- 1. Add nullable 384-dim embedding column (existing rows remain valid until backfilled)
alter table public.schemes
  add column if not exists embedding vector(384);

-- 2. HNSW cosine index for fast semantic similarity search
create index if not exists schemes_embedding_hnsw_idx
  on public.schemes
  using hnsw (embedding vector_cosine_ops);

-- 3. Cosine similarity RPC function with state/category filtering
-- Note: multilingual-e5-small embeddings have higher baseline cosine similarity than
-- some English-only models; 0.72-0.78 filters unrelated schemes while retaining
-- relevant Hindi, Hinglish, and English paraphrases.
create or replace function public.match_schemes(
  query_embedding vector(384),
  match_threshold float default 0.72,
  match_count int default 10,
  filter_state text default null,
  filter_category text default null
)
returns table (
  id uuid,
  slug text,
  title text,
  state text,
  category text,
  eligibility text,
  benefits text,
  documents_required text[],
  official_url text,
  keywords text[],
  source_type text,
  last_updated timestamptz,
  similarity float
)
language sql
stable
set search_path = public, extensions
as $$
  select
    s.id,
    s.slug,
    s.title,
    s.state,
    s.category,
    s.eligibility,
    s.benefits,
    s.documents_required,
    s.official_url,
    s.keywords,
    s.source_type,
    s.last_updated,
    (1 - (s.embedding <=> query_embedding))::float as similarity
  from public.schemes s
  where s.embedding is not null
    and (1 - (s.embedding <=> query_embedding)) >= match_threshold
    and (
      filter_state is null
      or btrim(filter_state) = ''
      or (
        lower(btrim(filter_state)) = 'others'
        and lower(s.state) not in ('central', 'uttar pradesh')
      )
      or lower(s.state) = lower(btrim(filter_state))
    )
    and (
      filter_category is null
      or btrim(filter_category) = ''
      or lower(s.category) = lower(btrim(filter_category))
    )
  order by s.embedding <=> query_embedding asc
  limit least(greatest(coalesce(match_count, 10), 1), 40);
$$;

grant execute on function public.match_schemes(vector(384), float, int, text, text)
  to anon, authenticated, service_role;
