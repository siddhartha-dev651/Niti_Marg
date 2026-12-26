import { hasHfToken, transcribeAudio } from "../server/hf.js";
import { executeSearch } from "./search.js";

const MAX_RAW_BODY_BYTES = 6_000_000;
const MAX_AUDIO_BYTES = 4_200_000;
const MIN_AUDIO_BYTES = 64;

const EXT_MIME = {
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  mpeg: "audio/mpeg",
  ogg: "audio/ogg",
  webm: "audio/webm",
  flac: "audio/flac",
};

const ALLOWED_MIMES = new Set([
  "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/wav", "audio/x-wav",
  "audio/wave", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/webm", "audio/flac",
]);

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

function normalizeMime(declared, filename = "") {
  const clean = String(declared || "").split(";")[0].trim().toLowerCase();
  if (clean === "audio/m4a" || clean === "audio/x-m4a" || clean === "audio/mp4") return "audio/mp4";
  if (clean === "audio/x-wav" || clean === "audio/wave" || clean === "audio/wav") return "audio/wav";
  if (clean === "audio/mp3" || clean === "audio/mpeg") return "audio/mpeg";
  if (ALLOWED_MIMES.has(clean)) return clean;
  const ext = String(filename || "").toLowerCase().split(".").pop();
  if (ext && EXT_MIME[ext]) return EXT_MIME[ext];
  return "";
}

function detectMimeFromBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return "";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WAVE") {
    return "audio/wav";
  }
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") return "audio/mp4";
  if (buffer.subarray(0, 4).toString("ascii") === "OggS") return "audio/ogg";
  if (buffer.subarray(0, 4).toString("ascii") === "fLaC") return "audio/flac";
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return "audio/webm";
  if (buffer.subarray(0, 3).toString("ascii") === "ID3" ||
      (buffer[0] === 0xff && (buffer[1] === 0xfb || buffer[1] === 0xf3 || buffer[1] === 0xf2))) {
    return "audio/mpeg";
  }
  return "";
}

function decodeBase64Audio(raw) {
  if (typeof raw !== "string") return null;
  let mimeHint = "";
  let encoded = raw.trim();
  const dataUri = /^data:([^;,]+);base64,(.+)$/is.exec(encoded);
  if (dataUri) {
    mimeHint = dataUri[1];
    encoded = dataUri[2];
  }
  encoded = encoded.replace(/\s+/g, "");
  if (!encoded || encoded.length > MAX_RAW_BODY_BYTES || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    return null;
  }
  const buffer = Buffer.from(encoded, "base64");
  if (buffer.length > MAX_AUDIO_BYTES) {
    throw Object.assign(new Error("Audio too large"), { status: 413, code: "audio_too_large" });
  }
  return { buffer, mimeHint };
}

async function readStreamBuffer(req, maxBytes) {
  if (Buffer.isBuffer(req.rawBody)) {
    if (req.rawBody.length > maxBytes) {
      throw Object.assign(new Error("Payload too large"), { status: 413, code: "audio_too_large" });
    }
    return req.rawBody;
  }
  if (typeof req.on !== "function") return Buffer.alloc(0);
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw Object.assign(new Error("Payload too large"), { status: 413, code: "audio_too_large" });
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function parseAudioRequest(req) {
  const contentType = String(req.headers?.["content-type"] || req.headers?.["Content-Type"] || "");
  const lowerCt = contentType.toLowerCase();
  const queryState = typeof req.query?.state === "string" ? req.query.state : "";
  const queryCategory = typeof req.query?.category === "string" ? req.query.category : "";
  const queryPhase = typeof req.query?.phase === "string" ? req.query.phase : "";

  // 1. multipart/form-data (parsed using native Node 22 Response.formData())
  if (lowerCt.startsWith("multipart/form-data")) {
    const raw = await readStreamBuffer(req, MAX_RAW_BODY_BYTES);
    if (!raw.length) throw Object.assign(new Error("Empty multipart body"), { status: 400, code: "invalid_audio" });
    const form = await new Response(raw, { headers: { "Content-Type": contentType } }).formData();
    const candidate = form.get("audio") || form.get("file") || [...form.values()].find(v => typeof v === "object" && v && typeof v.arrayBuffer === "function");
    if (!candidate || typeof candidate.arrayBuffer !== "function") {
      throw Object.assign(new Error("Missing audio file"), { status: 400, code: "invalid_audio" });
    }
    const buffer = Buffer.from(await candidate.arrayBuffer());
    if (buffer.length > MAX_AUDIO_BYTES) {
      throw Object.assign(new Error("Audio too large"), { status: 413, code: "audio_too_large" });
    }
    const detected = detectMimeFromBytes(buffer);
    const mimeType = normalizeMime(candidate.type, candidate.name) || detected;
    return {
      buffer,
      mimeType: detected || mimeType,
      state: String(form.get("state") || queryState),
      category: String(form.get("category") || queryCategory),
      phase: String(form.get("phase") || queryPhase),
    };
  }

  // 2. Raw binary audio/* upload
  if (lowerCt.startsWith("audio/")) {
    const buffer = await readStreamBuffer(req, MAX_AUDIO_BYTES);
    const detected = detectMimeFromBytes(buffer);
    return {
      buffer,
      mimeType: detected || normalizeMime(contentType),
      state: queryState,
      category: queryCategory,
      phase: queryPhase,
    };
  }

  // 3. JSON base64 payload
  let payload = req.body;
  if (!payload || typeof payload !== "object" || Buffer.isBuffer(payload)) {
    const raw = await readStreamBuffer(req, MAX_RAW_BODY_BYTES);
    if (!raw.length) throw Object.assign(new Error("Empty request body"), { status: 400, code: "invalid_audio" });
    try {
      payload = JSON.parse(raw.toString("utf8"));
    } catch {
      throw Object.assign(new Error("Invalid JSON body"), { status: 400, code: "invalid_audio" });
    }
  }
  const encoded = payload.audio || payload.audioBase64 || payload.data || payload.file;
  const decoded = decodeBase64Audio(encoded);
  if (!decoded) {
    throw Object.assign(new Error("Missing or invalid base64 audio"), { status: 400, code: "invalid_audio" });
  }
  const detected = detectMimeFromBytes(decoded.buffer);
  const declared = payload.mimeType || payload.contentType || decoded.mimeHint || (payload.format ? `audio/${payload.format}` : "");
  return {
    buffer: decoded.buffer,
    mimeType: detected || normalizeMime(declared, payload.filename),
    state: typeof payload.state === "string" ? payload.state : queryState,
    category: typeof payload.category === "string" ? payload.category : queryCategory,
    phase: typeof payload.phase === "string" ? payload.phase : queryPhase,
  };
}

export default async function voiceSearch(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ ok: false, error: "method" });
  }

  if (!hasHfToken()) {
    return res.status(503).json({ ok: false, error: "voice_unconfigured" });
  }

  let parsed;
  try {
    parsed = await parseAudioRequest(req);
  } catch (err) {
    const status = err?.status === 413 ? 413 : 400;
    return res.status(status).json({ ok: false, error: err?.code || "invalid_audio" });
  }

  if (!parsed.buffer || parsed.buffer.length < MIN_AUDIO_BYTES || !parsed.mimeType || !ALLOWED_MIMES.has(parsed.mimeType)) {
    return res.status(400).json({ ok: false, error: "invalid_audio" });
  }

  let transcript;
  try {
    transcript = (await transcribeAudio(parsed.buffer, parsed.mimeType, { timeoutMs: 25000 })).slice(0, 160).trim();
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      return res.status(504).json({ ok: false, error: "timeout" });
    }
    const status = err?.status === 429 ? 429 : err?.status === 503 ? 503 : 502;
    return res.status(status).json({ ok: false, error: err?.code || "transcription_failed" });
  }

  if (!transcript) {
    return res.status(200).json({
      ok: true,
      transcript: "",
      results: { schemes: [], needsLive: false, discovered: 0 },
    });
  }

  const searchResult = await executeSearch({
    q: transcript,
    state: parsed.state,
    category: parsed.category,
    phase: parsed.phase,
  });

  if (searchResult.status !== 200) {
    return res.status(searchResult.status).json({
      ok: false,
      transcript,
      error: searchResult.body?.error || "search_failed",
    });
  }

  return res.status(200).json({
    ok: true,
    transcript,
    results: searchResult.body,
  });
}
