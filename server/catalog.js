import { toPgVector } from "./hf.js";

const fields = "id,slug,title,state,category,eligibility,benefits,documents_required,official_url,keywords,source_type,last_updated";
const words = value => value.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) || [];
const filler = new Set(["scheme","schemes","yojana","yojna","government","govt","for","the","and","in","of","a","to","के","की","योजना"]);

export function terms(query) {
  const all = [...new Set(words(query))];
  const meaningful = all.filter(word => !filler.has(word));
  return meaningful.length ? meaningful : all;
}

// A single typo (including a transposition) is meaningful on longer terms only.
function near(a, b) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length));
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function score(row, tokens) {
  const title = words(row.title);
  const keywords = words([...row.keywords, row.category, row.state, row.slug].join(" "));
  const body = words([row.eligibility, row.benefits].join(" "));
  let total = 0;
  for (const term of tokens) {
    const matches = word => word === term || (term.length >= 3 && word.startsWith(term));
    if (title.some(matches)) total += 8;
    else if (keywords.some(matches)) total += 5;
    else if (body.some(matches)) total += 2;
    else if ([...title, ...keywords].some(word => near(term, word))) total += 1;
    else return 0;
  }
  return total;
}

export function matchesFilters(row, { state, category }) {
  const region = row.state.toLowerCase();
  return (!category || row.category.toLowerCase() === category.toLowerCase()) &&
    (!state || (state === "others" ? !["central", "uttar pradesh"].includes(region) : region === state.toLowerCase()));
}

export async function lookup(db, { q, state, category }) {
  function directory() {
    let query = db.from("schemes").select(fields);
    if (state === "others") query = query.neq("state", "Central").neq("state", "Uttar Pradesh");
    else if (state) query = query.ilike("state", state);
    if (category) query = query.ilike("category", category);
    return query.order("last_updated", { ascending: false }).order("slug");
  }

  const tokens = terms(q);
  // Only Unicode word tokens reach tsquery. The schema indexes title, keywords,
  // category, state, eligibility and benefits with the 'simple' configuration.
  const expression = tokens.map(word => word.length >= 3 ? word + ":*" : word).join(" & ");
  const query = q ? directory().textSearch("search_vector", expression, { config: "simple" }) : directory();
  const { data, error } = await query.limit(100);
  if (error) throw error;
  if (!q) return data;

  const found = new Map();
  function addMatches(rows) {
    for (const row of rows) {
      if (found.has(row.slug)) continue;
      const rank = score(row, tokens);
      if (rank) found.set(row.slug, { row, rank });
    }
  }
  addMatches(data);
  if (found.size < 2) {
    // No trigram extension or fuzzy RPC in the existing schema. Bound the
    // second pass to recent rows within the same state and category.
    const fuzzy = await directory().limit(300);
    if (fuzzy.error) throw fuzzy.error;
    addMatches(fuzzy.data);
  }
  return [...found.values()]
    .sort((a, b) => b.rank - a.rank).slice(0, 40).map(hit => hit.row);
}

export async function semanticLookup(db, { state, category }, embedding, { threshold = 0.76, limit = 10 } = {}) {
  const vectorLiteral = toPgVector(embedding);
  if (!vectorLiteral || typeof db?.rpc !== "function") return [];
  const { data, error } = await db.rpc("match_schemes", {
    query_embedding: vectorLiteral,
    match_threshold: threshold,
    match_count: limit,
    filter_state: state || null,
    filter_category: category || null,
  });
  if (error) {
    console.warn("match_schemes RPC unavailable:", error.message || error);
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.map(({ similarity, ...row }) => row);
}

export function mergeSchemes(keywordRows, semanticRows, max = 40) {
  const merged = new Map();
  for (const row of keywordRows || []) {
    if (row?.slug && !merged.has(row.slug)) merged.set(row.slug, row);
  }
  for (const row of semanticRows || []) {
    if (row?.slug && !merged.has(row.slug)) merged.set(row.slug, row);
  }
  return [...merged.values()].slice(0, max);
}
