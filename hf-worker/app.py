"""NitiMarg Hugging Face Spaces Sync Worker (FastAPI, CPU embeddings, Supabase upsert)."""

from __future__ import annotations

import asyncio
import hmac
import html
import io
import logging
import os
import re
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import parse_qs, unquote, urlencode, urljoin, urlparse, urlunparse

import feedparser
import httpx
import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from pypdf import PdfReader
from sentence_transformers import SentenceTransformer
from supabase import Client, create_client

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("nitimarg-worker")

PIB_RSS_URL = "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3"
MODEL_NAME = "intfloat/multilingual-e5-small"
EMBEDDING_DIM = 384
SIMILARITY_DEDUP_THRESHOLD = 0.88
MAX_AGE_DAYS = 45
MAX_PDF_BYTES = 10_000_000
MAX_PDF_PAGES = 15
MAX_PDF_CHARS = 120_000
MAX_REDIRECTS = 3
IST = timezone(timedelta(hours=5, minutes=30))
USER_AGENT = "NitiMargWorker/1.0 (+https://nitimarg.vercel.app)"

SCHEME_RE = re.compile(
    r"\b(?:schemes?|yojana|yojna|scholarships?|chhatravritti|pensions?|subsid(?:y|ies)|"
    r"anudan|grants?|welfare|kalyan|awas|aawas|bima|samman nidhi|instal+ments?|"
    r"ration card|e-?shram|atal pension|ayushman|pradhan mantri|mukhyamantri|"
    r"pm[- ]?(?:kisan|jay|ay|awas|fby|uy|sby|jjby|jdy|mvy|kvy|svanidhi|vishwakarma|"
    r"surya ghar|sym|egp|ksy|my)|kisan credit card|kcc|mudra|ujjwala|sukanya|"
    r"ladli|ladki|kanya sumangala|lakhpati didi|subhadra|mahatari|gruha lakshmi|"
    r"last date|deadline|apply by|registration)\b",
    re.IGNORECASE,
)

UPDATE_VERB_RE = re.compile(
    r"\b(?:eligib\w*|apply|applications?|registr\w*|enrol\w*|deadline|last date|"
    r"beneficiar\w*|benefits?|instal+ments?|payments?|subsid(?:y|ies)|launch\w*|"
    r"roll\w* out|extend\w*|expan\w*|announc\w*|revis\w*|increas\w*|grant\w*|"
    r"payouts?|disburs\w*|approv\w*|open\w*)\b",
    re.IGNORECASE,
)

ELIGIBILITY_CUE_RE = re.compile(
    r"\b(?:eligib\w*|who can apply|target group|age limit|annual income|family income|"
    r"income limit|beneficiar\w*|criteria|residents? of|citizen\w* of|landholding|"
    r"below poverty line|bpl|sc/st|obc|ews|widow|senior citizen|student\w*|farmer\w*)\b",
    re.IGNORECASE,
)

DOCUMENT_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("Aadhaar Card", re.compile(r"\baadhaa?r\b", re.I)),
    ("PAN Card", re.compile(r"\bpan\s+card\b|\bpermanent account number\b", re.I)),
    ("Ration Card", re.compile(r"\bration\s+card\b|\bbpl\s+card\b", re.I)),
    ("Income Certificate", re.compile(r"\bincome\s+certificate\b", re.I)),
    ("Caste Certificate", re.compile(r"\bcaste\s+certificate\b|\bsc/st/obc\s+certificate\b", re.I)),
    ("Domicile / Residence Certificate", re.compile(r"\bdomicile\b|\bresiden(?:ce|tial)\s+(?:certificate|proof)\b", re.I)),
    ("Bank Passbook / Account Details", re.compile(r"\bbank\s+(?:passbook|account|statement)\b|\bifsc\b", re.I)),
    ("Passport-size Photograph", re.compile(r"\bpassport[- ]size\s+photo\w*|\brecent\s+photograph\b", re.I)),
    ("Birth Certificate", re.compile(r"\bbirth\s+certificate\b", re.I)),
    ("Age Proof", re.compile(r"\bage\s+proof\b", re.I)),
    ("Educational Marksheet / Certificate", re.compile(r"\bmark[- ]?sheet\b|\bpassing\s+certificate\b|\bbonafide\b", re.I)),
    ("Land Records (Khatauni / Khasra)", re.compile(r"\bkhatauni\b|\bkhasra\b|\bland\s+(?:record|ownership|document)\w*\b", re.I)),
    ("Disability Certificate", re.compile(r"\bdisability\s+certificate\b|\bdivyang\s+certificate\b", re.I)),
    ("Death Certificate", re.compile(r"\bdeath\s+certificate\b", re.I)),
    ("Voter ID Card", re.compile(r"\bvoter\s+id\b|\bepic\s+card\b", re.I)),
    ("Driving Licence", re.compile(r"\bdriving\s+licen[cs]e\b", re.I)),
    ("Admission / Fee Receipt", re.compile(r"\badmission\s+(?:slip|receipt|letter)\b|\bfee\s+receipt\b", re.I)),
    ("Mobile Number (Aadhaar-linked)", re.compile(r"\bmobile\s+number\b", re.I)),
    ("e-KYC Verification", re.compile(r"\be-?kyc\b", re.I)),
    ("Self-Declaration Form", re.compile(r"\bself[- ]declaration\b|\bundertaking\b", re.I)),
]

DOC_SECTION_RE = re.compile(
    r"(?:documents?\s+required|required\s+documents?|list\s+of\s+documents?|enclosures?|supporting\s+documents?)",
    re.IGNORECASE,
)
ELIG_SECTION_RE = re.compile(
    r"(?:eligibility\s+criteria|eligibility|who\s+(?:can|may)\s+apply|beneficiar(?:y|ies)\s+criteria)",
    re.IGNORECASE,
)
STOP_SECTION_RE = re.compile(
    r"^(?:\d+[.)]\s*)?(?:how\s+to\s+apply|application\s+process|benefits?|mode\s+of\s+payment|monitoring|annexure|appendix|contact\s+us)\b",
    re.IGNORECASE,
)
TRACKING_PARAMS = {
    "oc", "ref", "ref_src", "src", "source", "output", "amp", "fbclid", "gclid",
    "guccounter", "guce_referrer", "ns_mchannel", "ns_source", "ns_campaign",
}
POSTED_ON_RE = re.compile(
    r"Posted On:\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?)\s*([AP]M)?",
    re.IGNORECASE,
)
PDF_HREF_RE = re.compile(r"""href=["']([^"'<>]+\.pdf(?:\?[^"'<>]*)?)["']""", re.IGNORECASE)
TAG_RE = re.compile(r"<[^>]*>")
SCRIPT_STYLE_RE = re.compile(r"<(script|style)\b[^>]*>[\s\S]*?</\1>", re.IGNORECASE)
WHITESPACE_RE = re.compile(r"[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+")


class WorkerState:
    def __init__(self) -> None:
        self.model: SentenceTransformer | None = None
        self.model_lock = asyncio.Lock()
        self.sync_lock = asyncio.Lock()
        self.warmup_task: asyncio.Task[SentenceTransformer] | None = None
        self.last_sync_at: str | None = None
        self.last_sync_result: dict[str, Any] | None = None


state = WorkerState()


class SyncRequest(BaseModel):
    pdf_urls: list[str] = Field(default_factory=list, max_length=15)
    backfill_schemes: bool = True
    max_pib_enrich: int = Field(default=10, ge=0, le=25)


def _has_real_env(name: str) -> bool:
    val = os.getenv(name, "").strip()
    return bool(val and not val.startswith("your-"))


def _get_supabase_client() -> Client:
    raw_url = os.getenv("SUPABASE_URL", "").strip()
    url = re.sub(r"/rest/v1/?$", "", raw_url).rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or raw_url.startswith("your-"):
        raise RuntimeError("Missing SUPABASE_URL")
    if not key or key.startswith("your-"):
        raise RuntimeError("Missing SUPABASE_SERVICE_ROLE_KEY")
    return create_client(url, key)


def _is_official_host(host: str) -> bool:
    bare = (host or "").lower().removeprefix("www.")
    return bool(re.fullmatch(r"[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:gov|nic)\.in", bare))


def _is_pib_host(host: str) -> bool:
    bare = (host or "").lower().removeprefix("www.")
    return bare == "pib.gov.in" or bare.endswith(".pib.gov.in")


def _safe_official_url(raw_url: str) -> str | None:
    if not isinstance(raw_url, str) or len(raw_url) > 2048:
        return None
    try:
        parsed = urlparse(html.unescape(raw_url).strip())
    except Exception:
        return None
    if parsed.scheme != "https" or parsed.username or parsed.password or parsed.port:
        return None
    try:
        path_query = unquote(parsed.path + "?" + parsed.query)
    except Exception:
        return None
    if re.search(r"(?:https?:|//|\\)", path_query, re.I):
        return None
    if not _is_official_host(parsed.hostname or ""):
        return None
    return urlunparse(parsed._replace(fragment=""))


def _canonical_pib_url(raw_url: str) -> str | None:
    if not isinstance(raw_url, str) or len(raw_url) > 1800:
        return None
    try:
        parsed = urlparse(html.unescape(raw_url).strip())
    except Exception:
        return None
    if parsed.scheme not in {"http", "https"} or parsed.username or parsed.password or parsed.port:
        return None
    host = (parsed.hostname or "").lower()
    if host in {"pib.gov.in", "www.pib.gov.in"}:
        prid = parse_qs(parsed.query).get("PRID", [""])[0]
        if re.fullmatch(r"\d{1,12}", prid):
            return f"https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID={prid}&reg=1&lang=1"
    return _safe_official_url(raw_url)


def _clean_text(value: str | None) -> str:
    if not value:
        return ""
    unescaped = html.unescape(html.unescape(value))
    no_scripts = SCRIPT_STYLE_RE.sub(" ", unescaped)
    no_tags = TAG_RE.sub(" ", no_scripts)
    return WHITESPACE_RE.sub(" ", no_tags).strip()


def _summarize(description: str, title: str) -> str:
    sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])(?<!\bRs\.)\s+", description, flags=re.I)
        if len(s.strip()) >= 15 and s.strip() != title
    ]
    picked = (
        next((s for s in sentences if re.search(r"\b(?:eligib\w*|can apply|last date|deadline)\b", s, re.I)), None)
        or next((s for s in sentences if UPDATE_VERB_RE.search(s)), None)
        or (sentences[0] if sentences else title)
    )
    if len(picked) <= 280:
        return picked
    return re.sub(r"\s+\S*$", "", picked[:279]) + "…"


def _parse_iso_timestamp(value: str | None) -> str | None:
    if not value:
        return None
    raw = _clean_text(value)
    if not raw:
        return None

    # ISO 8601
    try:
        iso_candidate = raw.replace("Z", "+00:00")
        dt = datetime.fromisoformat(iso_candidate)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=IST)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except ValueError:
        pass

    # RFC 2822 (standard RSS pubDate)
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except Exception:
        pass

    # PIB IST format: "21 DEC 2026 4:09 PM" or "21 Dec 2026 16:09"
    m = re.fullmatch(r"(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\s+(\d{1,2}:\d{2}(?::\d{2})?)\s*([AP]M)?", raw, re.I)
    if m:
        time_str = m.group(2) + (f" {m.group(3).upper()}" if m.group(3) else "")
        for fmt in ("%d %b %Y %I:%M %p", "%d %B %Y %I:%M %p", "%d %b %Y %I:%M:%S %p", "%d %b %Y %H:%M", "%d %B %Y %H:%M"):
            try:
                dt = datetime.strptime(f"{m.group(1)} {time_str}", fmt).replace(tzinfo=IST)
                return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
            except ValueError:
                continue

    return None


def _is_fresh_enough(published_at: str | None, max_age_days: int = MAX_AGE_DAYS) -> bool:
    if not published_at:
        return True
    try:
        dt = datetime.fromisoformat(published_at.replace("Z", "+00:00"))
    except ValueError:
        return False
    now = datetime.now(timezone.utc)
    return (now - timedelta(days=max_age_days)) <= dt <= (now + timedelta(days=1))


def _normalize_dedup_url(raw_url: str) -> str:
    try:
        parsed = urlparse(raw_url)
        host = (parsed.hostname or "").lower().removeprefix("www.").removeprefix("amp.")
        if host == "pib.gov.in":
            prid = parse_qs(parsed.query).get("PRID", [""])[0]
            if re.fullmatch(r"\d{1,12}", prid):
                return f"pib:{prid}"
        kept_params = [
            (k, v)
            for k, vals in parse_qs(parsed.query, keep_blank_values=False).items()
            for v in vals
            if not k.lower().startswith("utm_") and k.lower() not in TRACKING_PARAMS
        ]
        kept_params.sort(key=lambda item: (item[0], item[1]))
        path = re.sub(r"/amp/?$", "", parsed.path, flags=re.I).rstrip("/").lower() or "/"
        qs = urlencode(kept_params)
        return f"{host}{path}" + (f"?{qs}" if qs else "")
    except Exception:
        return raw_url.strip().lower()


def _normalize_dedup_title(title: str) -> str:
    cleaned = re.sub(r"[^\w\s]", " ", _clean_text(title).lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned if len(cleaned) >= 20 else ""


def _to_pg_vector(vec: np.ndarray) -> str:
    return "[" + ",".join(f"{float(v):.6f}" for v in vec) + "]"


def extract_checklist(text: str) -> dict[str, list[str]]:
    """Extract clean, deduplicated eligibility points and required document names from PDF/HTML text."""
    lines = [
        re.sub(r"^[\s•●▪◦\-–—*\d.)]+", "", line).strip()
        for line in re.split(r"[\r\n]+", text)
    ]
    lines = [WHITESPACE_RE.sub(" ", line) for line in lines if len(line) >= 4]

    eligibility: list[str] = []
    documents: list[str] = []
    seen_elig: set[str] = set()
    seen_docs: set[str] = set()
    mode: str | None = None

    for line in lines:
        if len(line) <= 75 and DOC_SECTION_RE.search(line):
            mode = "doc"
            continue
        if len(line) <= 75 and ELIG_SECTION_RE.search(line):
            mode = "elig"
            continue
        if mode and len(line) <= 75 and STOP_SECTION_RE.match(line):
            mode = None
            continue

        if mode == "elig" and 18 <= len(line) <= 280:
            key = line.lower()
            if key not in seen_elig and len(eligibility) < 8:
                seen_elig.add(key)
                eligibility.append(line)
        elif mode == "doc" and 6 <= len(line) <= 140:
            key = line.lower()
            if key not in seen_docs and len(documents) < 15:
                seen_docs.add(key)
                documents.append(line)

    # Supplement with cue-based sentence extraction for eligibility
    if len(eligibility) < 4:
        sentences = re.split(r"(?<=[.!?])\s+", WHITESPACE_RE.sub(" ", text))
        for sentence in sentences:
            s = sentence.strip()
            if 25 <= len(s) <= 280 and ELIGIBILITY_CUE_RE.search(s):
                key = s.lower()
                if key not in seen_elig:
                    seen_elig.add(key)
                    eligibility.append(s)
                if len(eligibility) >= 6:
                    break

    # Supplement with canonical Indian government document names mentioned in the text
    for label, pattern in DOCUMENT_PATTERNS:
        if pattern.search(text) and label.lower() not in seen_docs:
            seen_docs.add(label.lower())
            documents.append(label)
        if len(documents) >= 15:
            break

    return {
        "eligibility": eligibility,
        "documents_required": documents,
    }


def _extract_pdf_text_sync(pdf_bytes: bytes) -> tuple[str, str]:
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if reader.is_encrypted:
        return "", ""
    meta_title = ""
    if reader.metadata and reader.metadata.title:
        meta_title = _clean_text(str(reader.metadata.title))[:220]
    parts: list[str] = []
    total_chars = 0
    for page in reader.pages[:MAX_PDF_PAGES]:
        try:
            page_text = page.extract_text() or ""
        except Exception:
            continue
        if not page_text:
            continue
        parts.append(page_text)
        total_chars += len(page_text)
        if total_chars >= MAX_PDF_CHARS:
            break
    return meta_title, "\n".join(parts)[:MAX_PDF_CHARS]


async def _load_model() -> SentenceTransformer:
    if state.model is not None:
        return state.model
    async with state.model_lock:
        if state.model is None:
            logger.info("Loading embedding model %s on CPU...", MODEL_NAME)
            state.model = await asyncio.to_thread(lambda: SentenceTransformer(MODEL_NAME, device="cpu"))
            logger.info("Embedding model loaded.")
    return state.model


def _encode_passages_sync(model: SentenceTransformer, texts: list[str]) -> np.ndarray:
    prefixed = ["passage: " + WHITESPACE_RE.sub(" ", t or "").strip()[:600] for t in texts]
    vectors = model.encode(
        prefixed,
        normalize_embeddings=True,
        convert_to_numpy=True,
        batch_size=16,
        show_progress_bar=False,
    )
    if vectors.ndim == 1:
        vectors = vectors.reshape(1, -1)
    if vectors.shape[1] != EMBEDDING_DIM:
        raise ValueError(f"Expected {EMBEDDING_DIM}-dim embeddings, got {vectors.shape}")
    return vectors.astype(np.float32, copy=False)


async def _fetch_official_bytes(
    client: httpx.AsyncClient,
    url: str,
    *,
    allow_pib_only: bool = False,
    max_bytes: int = 2_000_000,
    timeout_s: float = 10.0,
) -> tuple[bytes, str]:
    current = url
    for hop in range(MAX_REDIRECTS + 1):
        parsed = urlparse(current)
        if parsed.scheme != "https" or parsed.username or parsed.password or parsed.port:
            raise ValueError("Disallowed URL scheme or credentials")
        host = parsed.hostname or ""
        if allow_pib_only and not _is_pib_host(host):
            raise ValueError("Redirect left PIB host")
        if not allow_pib_only and not _is_official_host(host):
            raise ValueError("Disallowed non-official host")

        async with client.stream("GET", current, timeout=timeout_s) as resp:
            if resp.status_code in {301, 302, 303, 307, 308}:
                location = resp.headers.get("location")
                if not location or hop == MAX_REDIRECTS:
                    raise ValueError("Too many redirects")
                current = urljoin(current, location)
                continue
            resp.raise_for_status()
            chunks: list[bytes] = []
            size = 0
            async for chunk in resp.aiter_bytes():
                size += len(chunk)
                if size > max_bytes:
                    raise ValueError("Response exceeded maximum allowed size")
                chunks.append(chunk)
            return b"".join(chunks), resp.headers.get("content-type", "")
    raise ValueError("Too many redirects")


async def _fetch_pib_rss(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    raw_xml, _ = await _fetch_official_bytes(client, PIB_RSS_URL, allow_pib_only=True, timeout_s=10.0)
    if b"<!DOCTYPE" in raw_xml.upper():
        raise ValueError("Unexpected DOCTYPE in PIB RSS")
    parsed = feedparser.parse(raw_xml)
    rows: list[dict[str, Any]] = []
    for entry in parsed.entries or []:
        official_url = _canonical_pib_url(entry.get("link", ""))
        if not official_url:
            continue
        title = _clean_text(entry.get("title", ""))
        body = _clean_text(entry.get("summary") or entry.get("description") or "").strip("-–—:| ")
        if not title or not SCHEME_RE.search(f"{title} {body}"):
            continue
        published_at = _parse_iso_timestamp(entry.get("published") or entry.get("updated"))
        if published_at and not _is_fresh_enough(published_at):
            continue
        rows.append({
            "title": title[:320],
            "summary": _summarize(body, title),
            "official_url": official_url,
            "source": "PIB",
            "published_at": published_at,
        })
    return rows


async def _enrich_pib_release(client: httpx.AsyncClient, row: dict[str, Any]) -> list[str]:
    """Fetch PIB iframe release for exact IST timestamp, summary, and official PDF links."""
    if not row["official_url"].startswith("https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID="):
        return []
    raw_html, _ = await _fetch_official_bytes(client, row["official_url"], allow_pib_only=True, timeout_s=6.0)
    doc = raw_html.decode("utf-8", errors="replace")
    posted = POSTED_ON_RE.search(doc)
    if posted:
        raw_dt = posted.group(1) + (f" {posted.group(2).upper()}" if posted.group(2) else "")
        iso = _parse_iso_timestamp(raw_dt)
        if iso:
            row["published_at"] = iso
        intro = re.split(r"<table\b", doc[posted.start():posted.start() + 12_000], flags=re.I)[0]
        paragraphs = [_clean_text(m.group(1)) for m in re.finditer(r"<p\b[^>]*>([\s\S]*?)</p>", intro, re.I)]
        joined = " ".join(p for p in paragraphs if p)
        if joined:
            cleaned = re.sub(r"^[A-Za-z ]{2,50}:\s*\d{1,2}\s+[A-Za-z]+\s+\d{4}\s+", "", joined)
            row["summary"] = _summarize(cleaned, row["title"])

    found_pdfs: list[str] = []
    for match in PDF_HREF_RE.finditer(doc):
        resolved = urljoin(row["official_url"], html.unescape(match.group(1)).strip())
        if resolved.startswith("http://"):
            resolved = "https://" + resolved[7:]
        safe = _safe_official_url(resolved)
        if safe and safe not in found_pdfs:
            found_pdfs.append(safe)
        if len(found_pdfs) >= 3:
            break
    return found_pdfs


async def _process_pdf(client: httpx.AsyncClient, pdf_url: str) -> dict[str, Any] | None:
    safe_url = _safe_official_url(pdf_url)
    if not safe_url:
        return None
    pdf_bytes, content_type = await _fetch_official_bytes(
        client, safe_url, allow_pib_only=False, max_bytes=MAX_PDF_BYTES, timeout_s=15.0
    )
    if not pdf_bytes.startswith(b"%PDF-") and "pdf" not in content_type.lower():
        raise ValueError("URL did not return a PDF document")
    meta_title, text = await asyncio.to_thread(_extract_pdf_text_sync, pdf_bytes)
    if len(text.strip()) < 40:
        return None
    checklist = extract_checklist(text)
    fallback_title = os.path.basename(urlparse(safe_url).path).replace(".pdf", "").replace("_", " ").replace("-", " ").strip().title()
    title = meta_title or fallback_title or "Official Scheme Notification"
    return {
        "official_url": safe_url,
        "title": title[:220],
        "summary": _summarize(_clean_text(text[:2000]), title),
        "eligibility": checklist["eligibility"],
        "documents_required": checklist["documents_required"],
        "source": (urlparse(safe_url).hostname or "").lower().removeprefix("www."),
    }


def _dedupe_rows_exact(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_url: dict[str, dict[str, Any]] = {}
    by_title: dict[str, str] = {}
    for row in rows:
        url_key = _normalize_dedup_url(row["official_url"])
        title_key = _normalize_dedup_title(row["title"])
        existing_key = url_key if url_key in by_url else by_title.get(title_key)
        if not existing_key:
            by_url[url_key] = row
            if title_key:
                by_title[title_key] = url_key
            continue
        prev = by_url[existing_key]
        prev_official = _is_official_host(urlparse(prev["official_url"]).hostname or "")
        cur_official = _is_official_host(urlparse(row["official_url"]).hostname or "")
        prefer_new = (cur_official and not prev_official) or (
            cur_official == prev_official and bool(row.get("published_at")) and not prev.get("published_at")
        )
        if prefer_new:
            if not row.get("published_at") and prev.get("published_at"):
                row["published_at"] = prev["published_at"]
            del by_url[existing_key]
            by_url[url_key] = row
            if title_key:
                by_title[title_key] = url_key
        elif not prev.get("published_at") and row.get("published_at"):
            prev["published_at"] = row["published_at"]
    return list(by_url.values())


def _dedupe_with_embeddings(
    model: SentenceTransformer,
    candidates: list[dict[str, Any]],
    existing_rows: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], int]:
    if not candidates:
        return [], 0
    recent_existing = existing_rows[:60]

    def embed_text(r: dict[str, Any]) -> str:
        t = (r.get("title") or "").strip()
        s = (r.get("summary") or "").strip()
        return f"{t}. {s[:180]}" if s and s != t else t

    all_texts = [embed_text(r) for r in candidates] + [embed_text(r) for r in recent_existing]
    all_vecs = _encode_passages_sync(model, all_texts)
    cand_vecs = all_vecs[:len(candidates)]
    db_vecs = all_vecs[len(candidates):]

    kept: list[dict[str, Any]] = []
    kept_vecs: list[np.ndarray] = []
    skipped = 0

    for idx, row in enumerate(candidates):
        vec = cand_vecs[idx]
        url_key = _normalize_dedup_url(row["official_url"])
        is_official = _is_official_host(urlparse(row["official_url"]).hostname or "")

        if any(float(np.dot(vec, prev_vec)) > SIMILARITY_DEDUP_THRESHOLD for prev_vec in kept_vecs):
            skipped += 1
            continue

        dup_in_db = False
        for j, existing in enumerate(recent_existing):
            existing_url = existing.get("official_url") or ""
            if _normalize_dedup_url(existing_url) == url_key:
                continue
            existing_official = _is_official_host(urlparse(existing_url).hostname or "")
            if is_official and not existing_official:
                continue
            if float(np.dot(vec, db_vecs[j])) > SIMILARITY_DEDUP_THRESHOLD:
                dup_in_db = True
                break
        if dup_in_db:
            skipped += 1
            continue

        kept.append(row)
        kept_vecs.append(vec)

    return kept, skipped


def _backfill_scheme_embeddings(db: Client, model: SentenceTransformer) -> int:
    try:
        res = (
            db.table("schemes")
            .select("id,title,state,category,eligibility,benefits,documents_required,keywords")
            .is_("embedding", "null")
            .limit(100)
            .execute()
        )
    except Exception as exc:
        logger.warning("Skipping schemes embedding backfill (run vector_setup.sql first): %s", exc)
        return 0

    rows = res.data or []
    if not rows:
        return 0

    texts = []
    for r in rows:
        parts = [
            r.get("title") or "",
            r.get("state") or "",
            r.get("category") or "",
            r.get("benefits") or "",
            r.get("eligibility") or "",
            " ".join(r.get("documents_required") or []),
            " ".join(r.get("keywords") or []),
        ]
        texts.append(" | ".join(p.strip() for p in parts if p and p.strip()))

    vecs = _encode_passages_sync(model, texts)
    updated = 0
    for row, vec in zip(rows, vecs):
        db.table("schemes").update({"embedding": _to_pg_vector(vec)}).eq("id", row["id"]).execute()
        updated += 1
    return updated


async def verify_worker_secret(
    x_worker_secret: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> None:
    expected = os.getenv("WORKER_SECRET", "").strip()
    if not expected or expected.startswith("your-"):
        raise HTTPException(status_code=503, detail="worker_secret_unconfigured")
    supplied = ""
    if x_worker_secret:
        supplied = x_worker_secret.strip()
    elif authorization and authorization.lower().startswith("bearer "):
        supplied = authorization[7:].strip()
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="unauthorized")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Warm the CPU embedding model in the background while keeping /health responsive.
    state.warmup_task = asyncio.create_task(_load_model())
    yield


app = FastAPI(title="NitiMarg HF Sync Worker", version="1.0.0", lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model": MODEL_NAME,
        "model_loaded": state.model is not None,
        "supabase_configured": _has_real_env("SUPABASE_URL") and _has_real_env("SUPABASE_SERVICE_ROLE_KEY"),
        "sync_in_progress": state.sync_lock.locked(),
        "last_sync_at": state.last_sync_at,
        "last_sync_result": state.last_sync_result,
    }


@app.post("/sync-now", dependencies=[Depends(verify_worker_secret)])
async def sync_now(payload: SyncRequest | None = None) -> dict[str, Any]:
    if state.sync_lock.locked():
        raise HTTPException(status_code=409, detail="sync_already_running")

    req = payload or SyncRequest()
    warnings: list[str] = []

    async with state.sync_lock:
        try:
            db = _get_supabase_client()
        except Exception as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        model = await _load_model()
        discovered_pdfs: dict[str, str | None] = {u: None for u in req.pdf_urls}
        raw_updates: list[dict[str, Any]] = []

        headers = {
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/xml, text/xml, text/html, application/pdf;q=0.9, */*;q=0.5",
        }
        async with httpx.AsyncClient(headers=headers, follow_redirects=False) as client:
            # 1. Fetch PIB Official RSS
            try:
                raw_updates = await _fetch_pib_rss(client)
            except Exception as exc:
                logger.warning("PIB RSS fetch failed: %s", exc)
                warnings.append(f"pib_rss_failed: {exc}")

            deduped = _dedupe_rows_exact(raw_updates)

            # 2. Enrich PIB releases missing dates/summaries and collect linked official PDFs
            to_enrich = [r for r in deduped if r["source"] == "PIB" and not r.get("published_at")][:req.max_pib_enrich]
            for row in to_enrich:
                try:
                    pdfs = await _enrich_pib_release(client, row)
                    for pdf_url in pdfs:
                        discovered_pdfs.setdefault(pdf_url, row.get("published_at"))
                except Exception as exc:
                    logger.debug("PIB enrich skipped for %s: %s", row["official_url"], exc)

            # Filter out anything older than 45 days after enrichment
            fresh_updates = _dedupe_rows_exact([r for r in deduped if _is_fresh_enough(r.get("published_at"))])

            # 3. Fetch & parse official government scheme PDFs into eligibility & document checklists
            pdf_checklists: list[dict[str, Any]] = []
            for pdf_url, linked_pub_date in list(discovered_pdfs.items())[:15]:
                try:
                    parsed_pdf = await _process_pdf(client, pdf_url)
                    if not parsed_pdf:
                        continue
                    pdf_checklists.append({
                        "official_url": parsed_pdf["official_url"],
                        "title": parsed_pdf["title"],
                        "eligibility": parsed_pdf["eligibility"],
                        "documents_required": parsed_pdf["documents_required"],
                    })
                    fresh_updates.append({
                        "title": parsed_pdf["title"][:320],
                        "summary": parsed_pdf["summary"],
                        "official_url": parsed_pdf["official_url"],
                        "source": parsed_pdf["source"],
                        "published_at": linked_pub_date,
                    })
                except Exception as exc:
                    logger.warning("PDF skipped (%s): %s", pdf_url, exc)
                    warnings.append(f"pdf_skipped: {pdf_url}")

        fresh_updates = _dedupe_rows_exact(fresh_updates)

        # 4. Read recent Supabase rows & deduplicate semantically using cosine > 0.88
        existing_rows: list[dict[str, Any]] = []
        try:
            existing_res = (
                db.table("scheme_updates")
                .select("official_url,title,summary,published_at")
                .order("published_at", desc=True, nullsfirst=False)
                .order("created_at", desc=True)
                .limit(120)
                .execute()
            )
            existing_rows = existing_res.data or []
        except Exception as exc:
            logger.warning("Could not read existing scheme_updates: %s", exc)

        existing_titles: dict[str, tuple[str, bool]] = {}
        for existing in existing_rows:
            title_key = _normalize_dedup_title(existing.get("title", ""))
            if not title_key:
                continue
            existing_url = existing.get("official_url", "")
            existing_is_official = _is_official_host(urlparse(existing_url).hostname or "")
            prev = existing_titles.get(title_key)
            if not prev or (existing_is_official and not prev[1]):
                existing_titles[title_key] = (existing_url, existing_is_official)

        title_filtered: list[dict[str, Any]] = []
        for row in fresh_updates:
            title_key = _normalize_dedup_title(row["title"])
            if not title_key or title_key not in existing_titles:
                title_filtered.append(row)
                continue
            existing_url, existing_is_official = existing_titles[title_key]
            cur_is_official = _is_official_host(urlparse(row["official_url"]).hostname or "")
            if _normalize_dedup_url(existing_url) == _normalize_dedup_url(row["official_url"]) or (
                cur_is_official and not existing_is_official
            ):
                title_filtered.append(row)
        skipped_exact = len(fresh_updates) - len(title_filtered)

        rows_to_upsert, skipped_semantic = await asyncio.to_thread(
            _dedupe_with_embeddings, model, title_filtered, existing_rows
        )

        # 5. Upsert directly into Supabase using SUPABASE_SERVICE_ROLE_KEY
        upserted = 0
        for incomplete in (False, True):
            batch = [r for r in rows_to_upsert if (r.get("published_at") is None) == incomplete]
            if not batch:
                continue
            try:
                db.table("scheme_updates").upsert(
                    batch,
                    on_conflict="official_url",
                    ignore_duplicates=incomplete,
                ).execute()
                upserted += len(batch)
            except Exception as exc:
                logger.error("scheme_updates upsert failed: %s", exc)
                raise HTTPException(status_code=502, detail="supabase_upsert_failed") from exc

        # 6. Backfill missing 384-dim embeddings on public.schemes
        schemes_embedded = 0
        if req.backfill_schemes:
            schemes_embedded = await asyncio.to_thread(_backfill_scheme_embeddings, db, model)

        synced_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        summary = {
            "ok": True,
            "synced_at": synced_at,
            "updates_fetched": len(raw_updates),
            "updates_upserted": upserted,
            "updates_skipped_duplicate": skipped_exact + skipped_semantic,
            "pdfs_processed": len(pdf_checklists),
            "pdf_checklists": pdf_checklists,
            "schemes_embedded": schemes_embedded,
            "warnings": warnings,
        }
        state.last_sync_at = synced_at
        state.last_sync_result = {
            k: summary[k]
            for k in ("updates_fetched", "updates_upserted", "updates_skipped_duplicate", "pdfs_processed", "schemes_embedded")
        }
        return summary
