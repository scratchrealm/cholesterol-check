// Simple client-side search over USDA food descriptions.
//
// USDA names read "Head, modifier, modifier", e.g. "Walnuts, honey roasted" or
// "Beef, steak, NFS" (NFS = not further specified). We favor foods whose head is
// exactly the query, and generic NFS entries, over dishes that merely contain the
// query word ("Walnut oil", "Steak sauce").

const SYNONYMS = {
  donut: "doughnut",
  yoghurt: "yogurt",
  chilli: "chili",
  catsup: "ketchup",
  aubergine: "eggplant",
  courgette: "zucchini",
  prawn: "shrimp",
  garbanzo: "chickpea",
};

// Words that mark a substitute or a variant the user probably did not mean.
const UNLIKELY = new Set(["meatless", "imitation", "substitute", "vegetarian", "baby", "toddler", "infant"]);
const VARIANT = new Set(["light", "lite", "reduced", "lowfat", "nonfat", "free", "diet", "low", "white"]);

export function tokens(text) {
  return text
    .toLowerCase()
    .split(/[^a-z0-9%]+/)
    .filter(Boolean)
    .map(stem);
}

function stem(w) {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function buildIndex(foods) {
  return foods.map((f) => {
    const segs = f.desc.split(",").map(tokens).filter((s) => s.length);
    return {
      segs,
      count: segs.reduce((n, s) => n + s.length, 0),
      nfs: /\bNFS\b/.test(f.desc),
      nsAsTo: /\bNS as to\b/.test(f.desc),
      brand: /\b[A-Z][A-Z'&]{2,}\b/.test(f.desc.replace(/\b(NFS|NS|USDA)\b/g, "")),
    };
  });
}

function matchKind(w, q) {
  if (w === q) return 2;
  if (w.startsWith(q)) return 1;
  return 0;
}

export function search(foods, index, query, limit = 25) {
  const q = tokens(query).map((t) => SYNONYMS[t] || t);
  if (q.length === 0) return [];
  const scored = [];
  for (let i = 0; i < foods.length; i++) {
    const { segs, count, nfs, nsAsTo, brand } = index[i];
    let score = 0;
    let ok = true;
    for (const t of q) {
      let best = 0;
      for (let s = 0; s < segs.length; s++) {
        for (const w of segs[s]) {
          const m = matchKind(w, t);
          if (!m) continue;
          const v = s === 0 ? (m === 2 ? 4 : 2.5) : s === 1 ? (m === 2 ? 2.5 : 1.2) : m === 2 ? 2 : 1;
          if (v > best) best = v;
        }
      }
      if (best === 0) { ok = false; break; }
      score += best;
    }
    if (!ok) continue;
    const head = segs[0] || [];
    const headExtra = head.filter((w) => !q.some((t) => matchKind(w, t))).length;
    score -= 1.5 * headExtra;
    if (headExtra === 0) score += 2;
    if (nfs) score += 2;
    if (nsAsTo) score += 0.5;
    const all = segs.flat();
    for (const w of all) {
      if (q.includes(w)) continue;
      if (UNLIKELY.has(w)) score -= 3;
      else if (VARIANT.has(w)) score -= 1;
      else if (w === "raw") score += 0.8;
      else if (w === "whole") score += 0.3;
    }
    if (brand) score -= 2;
    score -= 0.1 * count;
    scored.push([score, i]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, limit).map(([, i]) => foods[i]);
}
