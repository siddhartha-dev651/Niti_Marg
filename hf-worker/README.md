---
title: NitiMarg Sync Worker
emoji: "\U0001F4DC"
colorFrom: indigo
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
---

# NitiMarg Hugging Face Sync Worker

FastAPI worker for Hugging Face Spaces (Docker SDK, port `7860`) that:

- Fetches official **PIB RSS** (`ModId=6&Lang=1&Regid=3`) and official `.gov.in` / `.nic.in` scheme PDFs
- Extracts clean eligibility criteria and required document checklists using `pypdf`
- Computes 384-dim `intfloat/multilingual-e5-small` embeddings locally on CPU
- Deduplicates updates by normalized URL, normalized title, and cosine similarity (`> 0.88`)
- Upserts directly into Supabase using `SUPABASE_SERVICE_ROLE_KEY` and backfills missing `schemes.embedding` vectors

## Required Space Secrets

| Secret | Description |
| --- | --- |
| `WORKER_SECRET` | Random bearer/header secret protecting `POST /sync-now` |
| `SUPABASE_URL` | Supabase project URL (with or without `/rest/v1/`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (never expose client-side) |

## Endpoints

- `GET /health` — Returns service status, model load state, and last sync timestamp.
- `POST /sync-now` — Authenticated via `X-Worker-Secret: <secret>` or `Authorization: Bearer <secret>`.
  Optional JSON body:
  ```json
  {
    "pdf_urls": ["https://pmkisan.gov.in/Documents/guidelines.pdf"],
    "backfill_schemes": true,
    "max_pib_enrich": 10
  }
  ```
