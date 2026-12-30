import { unpack, classify, fmt } from "./rules.js";
import { buildIndex, search } from "./search.js";
import { searchBranded, RateLimitError, getKey, setKey } from "./brands.js";

const HISTORY_KEY = "cholesterol-check-history";
const HISTORY_MAX = 200;
const LABELS = { avoid: "Avoid", limit: "Limit", ok: "OK" };
const SUMMARY = {
  avoid: "Best avoided, or kept to rare small amounts, when lowering cholesterol.",
  limit: "Fine in small amounts, but worth limiting when lowering cholesterol.",
  ok: "Not a concern for cholesterol.",
};

const $ = (id) => document.getElementById(id);
let foods = [];
let index = [];
let byId = new Map();
let currentQuery = "";

async function load() {
  const rows = await (await fetch("data/foods.json")).json();
  foods = rows.map(unpack);
  index = buildIndex(foods);
  byId = new Map(foods.map((f) => [f.id, f]));
  $("status").textContent = `${foods.length.toLocaleString()} foods loaded.`;
  renderHistory();
}

// ---------- history ----------

function readHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(q, f, verdict) {
  const entry = { q, id: f.id, desc: f.desc, verdict, t: Date.now() };
  if (f.source === "Branded") entry.food = f; // not in the bundled data, so keep a copy
  const h = readHistory().filter((e) => e.q.toLowerCase() !== q.toLowerCase());
  h.unshift(entry);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, HISTORY_MAX)));
  renderHistory();
}

function renderHistory() {
  const h = readHistory();
  $("history-section").hidden = h.length === 0;
  $("history").replaceChildren(
    ...h.map((e) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.className = "history-item";
      b.innerHTML = `<span class="pill ${e.verdict}">${LABELS[e.verdict]}</span> <span class="hq"></span> <span class="hdesc"></span>`;
      b.querySelector(".hq").textContent = e.q;
      b.querySelector(".hdesc").textContent = e.desc;
      b.onclick = () => {
        $("q").value = e.q;
        if (e.food) {
          currentQuery = e.q;
          showFood(e.q, e.food, [e.food], false);
          showBrandButton(e.q);
        } else {
          runQuery(e.q, e.id, false);
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
      li.append(b);
      return li;
    })
  );
}

// ---------- search ----------

function runQuery(q, chosenId = null, record = true) {
  q = q.trim();
  if (!q || foods.length === 0) return;
  currentQuery = q;
  const results = search(foods, index, q);
  if (results.length === 0) {
    $("matches").hidden = true;
    $("brand-more").hidden = true;
    runBranded(q, true);
    return;
  }
  const chosen = (chosenId != null && byId.get(chosenId)) || results[0];
  showFood(q, chosen, results, record);
  showBrandButton(q);
}

function showBrandButton(q) {
  $("brand-more").hidden = false;
  $("brand-btn").textContent = `Search brand-name products for “${q}”`;
  $("brand-btn").onclick = () => runBranded(q, false);
}

async function runBranded(q, noLocalMatch) {
  const el = $("result");
  el.hidden = false;
  if (noLocalMatch) el.innerHTML = `<p class="none">No generic food matches. Searching brand-name products…</p>`;
  else $("brand-btn").textContent = "Searching brand-name products…";
  let results;
  try {
    results = await searchBranded(q);
  } catch (err) {
    if (q !== currentQuery) return;
    const msg =
      err instanceof RateLimitError
        ? `Brand-name search has hit its hourly limit${getKey() ? " for your key" : " for the shared demo key"}. ${getKey() ? "Try again later." : "Add a free key from api.data.gov in Settings below, or try again later."}`
        : `Brand-name search failed: ${err.message}`;
    if (noLocalMatch) {
      el.innerHTML = `<p class="none"></p>`;
      el.querySelector("p").textContent = msg;
    } else {
      showBrandButton(q);
      $("brand-btn").textContent = msg;
    }
    return;
  }
  if (q !== currentQuery) return; // the user has moved on
  if (results.length === 0) {
    el.innerHTML = `<p class="none"></p>`;
    el.querySelector("p").textContent = `No match for “${q}”, in generic foods or brand-name products. Try a simpler word, like “cheese”.`;
    $("matches").hidden = true;
    $("brand-more").hidden = true;
    return;
  }
  showFood(q, results[0], results, true);
  $("brand-more").hidden = true;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---------- result display ----------

function showFood(q, f, results, record) {
  const c = classify(f);
  const per = (x, d = 1) => (x == null ? "–" : fmt(x, d));
  const serv = f.servingGrams ? (x, d = 1) => (x == null ? "–" : fmt((x * f.servingGrams) / 100, d)) : null;
  const row = (label, x, unit, d = 1) =>
    `<tr><th>${label}</th><td>${per(x, d)}${x == null ? "" : unit}</td>${serv ? `<td>${serv(x, d)}${x == null ? "" : unit}</td>` : ""}</tr>`;
  const unsat = f.mufa != null && f.pufa != null ? f.mufa + f.pufa : null;
  const notes = [...c.notes];
  if (f.unsatEstimated) notes.push("The label does not list unsaturated fat, so it is estimated as total fat minus saturated and trans fat.");

  const el = $("result");
  el.hidden = false;
  el.innerHTML = `
    <div class="card ${c.verdict}">
      <div class="verdict">${LABELS[c.verdict]}</div>
      <div class="summary">${SUMMARY[c.verdict]}</div>
      <div class="food"></div>
    </div>
    <ul class="reasons">${c.reasons.map((r) => `<li>${r}</li>`).join("")}</ul>
    ${notes.length ? `<ul class="notes">${notes.map((r) => `<li>${r}</li>`).join("")}</ul>` : ""}
    <table class="nutr">
      <thead><tr><th></th><th>per 100 g</th>${serv ? `<th class="serv"></th>` : ""}</tr></thead>
      <tbody>
        ${row("Calories", f.kcal, "", 0)}
        ${row("Total fat", f.fat, " g")}
        ${row("Saturated fat", f.sat, " g")}
        ${row(f.unsatEstimated ? "Unsaturated fat (estimated)" : "Mono + polyunsaturated fat", unsat, " g")}
        ${row("Trans fat", f.trans, " g", 2)}
        ${row("Cholesterol", f.chol, " mg", 0)}
        ${row("Fiber", f.fiber, " g")}
        <tr><th>Calories from saturated fat</th><td>${fmt(c.satPct, 0)}%</td>${serv ? `<td>${fmt(c.satPct, 0)}%</td>` : ""}</tr>
      </tbody>
    </table>
    <p class="src">Source: <a target="_blank" rel="noopener" href="https://fdc.nal.usda.gov/food-details/${f.id}/nutrients">USDA FoodData Central #${f.id}</a> (${f.source === "Branded" ? "Branded Foods, from the product label" : f.source})</p>`;
  el.querySelector(".food").textContent = f.desc;
  if (serv) el.querySelector(".serv").textContent = `per ${f.servingLabel} (${fmt(f.servingGrams, 0)} g)`;

  const others = results.filter((r) => r.id !== f.id);
  $("matches").hidden = others.length === 0;
  $("matches-title").textContent = f.source === "Branded" ? "Other brand-name matches" : "Other matches";
  $("match-list").replaceChildren(
    ...others.map((r) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.className = "match";
      const v = classify(r).verdict;
      b.innerHTML = `<span class="pill ${v}">${LABELS[v]}</span> <span></span>`;
      b.querySelector("span:last-child").textContent = r.desc;
      b.onclick = () => {
        showFood(q, r, results, true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
      li.append(b);
      return li;
    })
  );

  if (record) saveHistory(q, f, c.verdict);
}

// ---------- wiring ----------

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  runQuery($("q").value);
});
$("clear-history").addEventListener("click", () => {
  if (confirm("Clear all past searches?")) {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
  }
});
$("api-key").value = getKey();
$("save-key").addEventListener("click", () => {
  setKey($("api-key").value);
  $("key-status").textContent = getKey() ? "Saved in this browser." : "Cleared; using the shared demo key.";
});

load().catch((err) => {
  $("status").textContent = "Could not load food data: " + err.message;
});
