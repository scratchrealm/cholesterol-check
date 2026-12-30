// Live search of USDA FoodData Central's Branded Foods (packaged products), used when the
// bundled generic foods have no match or the user asks for brand-name products.
// Values in the search response are per 100 g, taken from the product label.

import { tokens } from "./search.js";

const KEY_STORAGE = "cholesterol-check-fdc-key";
const DEMO_KEY = "DEMO_KEY"; // shared, about 10 requests per hour per IP address

export function getKey() {
  return localStorage.getItem(KEY_STORAGE) || "";
}

export function setKey(k) {
  if (k) localStorage.setItem(KEY_STORAGE, k.trim());
  else localStorage.removeItem(KEY_STORAGE);
}

export class RateLimitError extends Error {}

export async function searchBranded(query, pageSize = 50) {
  const params = new URLSearchParams({
    api_key: getKey() || DEMO_KEY,
    query,
    dataType: "Branded",
    pageSize: String(pageSize),
    requireAllWords: "true",
  });
  const resp = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?${params}`);
  if (resp.status === 429) throw new RateLimitError("rate limited");
  if (!resp.ok) throw new Error(`USDA search failed (${resp.status})`);
  const data = await resp.json();
  const seen = new Set();
  const out = [];
  for (const item of data.foods || []) {
    const f = toFood(item);
    if (!f) continue;
    const key = `${f.desc}|${f.kcal}|${f.sat}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  // USDA's ranking also matches ingredient lists; put products named after the query first.
  const q = tokens(query);
  const rank = (f) => {
    const words = tokens(f.desc);
    const named = q.filter((t) => words.some((w) => w.startsWith(t))).length;
    return named * 10 - words.length;
  };
  return out.map((f, i) => [rank(f), i, f]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[2]);
}

function toFood(item) {
  const n = {};
  for (const x of item.foodNutrients || []) {
    if (x.nutrientNumber && x.value != null && !(x.nutrientNumber in n)) n[x.nutrientNumber] = x.value;
  }
  const kcal = n["208"] ?? (n["268"] != null ? n["268"] / 4.184 : null);
  const fat = n["204"] ?? null;
  const sat = n["606"] ?? null;
  if (kcal == null || fat == null) return null;
  if (sat == null && fat >= 1) return null; // cannot judge without saturated fat
  const trans = n["605"] ?? null;
  // Labels rarely list mono- and polyunsaturated fat; estimate their sum from the rest.
  const unsat = Math.max(0, fat - (sat ?? 0) - (trans ?? 0));
  const brand = titleCase(item.brandName || item.brandOwner || "");
  const desc = titleCase(item.description || "");
  const unit = (item.servingSizeUnit || "").toUpperCase();
  const grams = item.servingSize && ["G", "GRM", "ML", "MLT"].includes(unit) ? item.servingSize : null;
  return {
    id: item.fdcId,
    desc: brand && !desc.toLowerCase().includes(brand.toLowerCase()) ? `${desc} (${brand})` : desc,
    source: "Branded",
    kcal,
    fat,
    sat: sat ?? 0,
    mufa: unsat,
    pufa: 0,
    unsatEstimated: true,
    trans,
    chol: n["601"] ?? null,
    fiber: n["291"] ?? null,
    servingLabel: grams ? (item.householdServingFullText || `${item.servingSize} ${unit === "MLT" || unit === "ML" ? "ml" : "g"}`) : null,
    servingGrams: grams,
  };
}

function titleCase(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/'S\b/g, "'s");
}
