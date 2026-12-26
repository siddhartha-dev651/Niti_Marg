export const HF_EMBED_URL = "https://router.huggingface.co/hf-inference/models/intfloat/multilingual-e5-small";
export const HF_WHISPER_URL = "https://router.huggingface.co/hf-inference/models/openai/whisper-large-v3-turbo";
export const EMBEDDING_DIM = 384;

export function hasHfToken() {
  const token = process.env.HF_TOKEN?.trim();
  return Boolean(token && !token.startsWith("your-"));
}

function getToken() {
  const token = process.env.HF_TOKEN?.trim();
  return token && !token.startsWith("your-") ? token : "";
}

function l2Normalize(vec) {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i];
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
    sumSq += v * v;
  }
  if (sumSq === 0) return null;
  const norm = Math.sqrt(sumSq);
  return vec.map(v => v / norm);
}

function toNormalizedVector(raw) {
  if (!Array.isArray(raw) || !raw.length) return null;
  // Already pooled: number[384]
  if (typeof raw[0] === "number") {
    return raw.length === EMBEDDING_DIM ? l2Normalize(raw) : null;
  }
  // Token-level matrix: number[tokens][384] -> mean pool then L2 normalize
  if (Array.isArray(raw[0]) && raw[0].length === EMBEDDING_DIM && typeof raw[0][0] === "number") {
    const pooled = new Array(EMBEDDING_DIM).fill(0);
    let validTokens = 0;
    for (const tokenVec of raw) {
      if (!Array.isArray(tokenVec) || tokenVec.length !== EMBEDDING_DIM) continue;
      for (let i = 0; i < EMBEDDING_DIM; i++) {
        const v = tokenVec[i];
        if (typeof v !== "number" || !Number.isFinite(v)) return null;
        pooled[i] += v;
      }
      validTokens++;
    }
    if (!validTokens) return null;
    for (let i = 0; i < EMBEDDING_DIM; i++) pooled[i] /= validTokens;
    return l2Normalize(pooled);
  }
  return null;
}

function extractBatchVectors(payload, expectedCount) {
  if (!Array.isArray(payload) || !payload.length) return [];
  if (expectedCount === 1) {
    // HF may return [384], [tokens][384], or [[384]] / [[tokens][384]]
    const direct = toNormalizedVector(payload);
    if (direct) return [direct];
    const nested = toNormalizedVector(payload[0]);
    return nested ? [nested] : [];
  }
  if (payload.length !== expectedCount) return [];
  const vectors = payload.map(toNormalizedVector);
  return vectors.every(Boolean) ? vectors : [];
}

export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i];
    const b = vecB[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function toPgVector(embedding) {
  if (!Array.isArray(embedding) || embedding.length !== EMBEDDING_DIM) return null;
  for (const v of embedding) {
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
  }
  return "[" + embedding.join(",") + "]";
}

export async function embedTexts(texts, { kind = "passage", timeoutMs = 5000 } = {}) {
  const token = getToken();
  if (!token || !Array.isArray(texts) || !texts.length) return [];
  const prefix = kind === "query" ? "query: " : "passage: ";
  const inputs = texts.map(t => prefix + String(t || "").replace(/\s+/g, " ").trim().slice(0, 600));

  const response = await fetch(HF_EMBED_URL, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      inputs,
      options: { wait_for_model: true },
    }),
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error("HF embedding request failed (" + response.status + ")"), {
      status: response.status,
    });
  }

  const payload = await response.json();
  return extractBatchVectors(payload, inputs.length);
}

export async function embedText(text, options = {}) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;
  const [vec] = await embedTexts([trimmed], { kind: "query", ...options });
  return vec || null;
}

export async function transcribeAudio(audioBuffer, mimeType = "audio/mp4", { timeoutMs = 25000 } = {}) {
  const token = getToken();
  if (!token) {
    throw Object.assign(new Error("Missing HF_TOKEN"), { code: "voice_unconfigured", status: 503 });
  }
  if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length === 0) {
    throw Object.assign(new Error("Empty audio payload"), { code: "invalid_audio", status: 400 });
  }

  const response = await fetch(HF_WHISPER_URL, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": mimeType,
      "x-wait-for-model": "true",
    },
    body: audioBuffer,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    await response.body?.cancel();
    const errCode = response.status === 503 ? "model_loading" : response.status === 429 ? "busy" : "transcription_failed";
    throw Object.assign(new Error("HF Whisper request failed (" + response.status + ")"), {
      status: response.status,
      code: errCode,
    });
  }

  const result = await response.json();
  const text = typeof result?.text === "string"
    ? result.text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim()
    : "";
  return text;
}
