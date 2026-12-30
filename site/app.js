import { unpack, classify, fmt } from "./rules.js";
import { buildIndex, search } from "./search.js";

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

async function load() {
  const rows = await (await fetch("data/foods.json")).json();
  foods = rows.map(unpack);
  index = buildIndex(foods);
  byId = new Map(foods.map((f) => [f.id, f]));
  $("status").textContent = `${foods.length.toLocaleString()} foods loaded.`;
  renderHistory();
}

function readHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(entry) {
  const h = readHistory().filter((e) => !(e.q.toLowerCase() === entry.q.toLowerCase()));
  h.unshift(entry);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, HISTORY_MAX)));
  renderHistory();
}

function renderHistory() {
  const h = readHistory();
  $("history-section").hidden = h.length === 0;
  const ul = $("history");
  ul.replaceChildren(
    ...h.map((e) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.className = "history-item";
      b.innerHTML = `<span class="pill ${e.verdict}">${LABELS[e.verdict]}</span> <span class="hq"></span> <span class="hdesc"></span>`;
      b.querySelector(".hq").textContent = e.q;
      b.querySelector(".hdesc").textContent = e.desc;
      b.onclick = () => {
        $("q").value = e.q;
        runQuery(e.q, e.id, false);
      };
      li.append(b);
      return li;
    })
  );
}

function runQuery(q, chosenId = null, record = true) {
  q = q.trim();
  if (!q || foods.length === 0) return;
  const results = search(foods, index, q);
  if (results.length === 0) {
    $("result").hidden = false;
    $("result").innerHTML = `<p class="none">No match for “<span></span>”. Try a simpler word, like “cheese” instead of a brand name.</p>`;
    $("result").querySelector("span").textContent = q;
    $("matches").hidden = true;
    return;
  }
  const chosen = (chosenId != null && byId.get(chosenId)) || results[0];
  showFood(q, chosen, results, record);
}

function showFood(q, f, results, record) {
  const c = classify(f);
  const per = (x, d = 1) => (x == null ? "–" : fmt(x, d));
  const serv = f.servingGrams ? (x, d = 1) => (x == null ? "–" : fmt((x * f.servingGrams) / 100, d)) : null;
  const row = (label, x, unit, d = 1) =>
    `<tr><th>${label}</th><td>${per(x, d)}${x == null ? "" : unit}</td>${serv ? `<td>${serv(x, d)}${x == null ? "" : unit}</td>` : ""}</tr>`;
  const unsat = f.mufa != null && f.pufa != null ? f.mufa + f.pufa : null;

  const el = $("result");
  el.hidden = false;
  el.innerHTML = `
    <div class="card ${c.verdict}">
      <div class="verdict">${LABELS[c.verdict]}</div>
      <div class="summary">${SUMMARY[c.verdict]}</div>
      <div class="food"></div>
    </div>
    <ul class="reasons">${c.reasons.map((r) => `<li>${r}</li>`).join("")}</ul>
    ${c.notes.length ? `<ul class="notes">${c.notes.map((r) => `<li>${r}</li>`).join("")}</ul>` : ""}
    <table class="nutr">
      <thead><tr><th></th><th>per 100 g</th>${serv ? `<th class="serv"></th>` : ""}</tr></thead>
      <tbody>
        ${row("Calories", f.kcal, "", 0)}
        ${row("Total fat", f.fat, " g")}
        ${row("Saturated fat", f.sat, " g")}
        ${row("Mono + polyunsaturated fat", unsat, " g")}
        ${row("Trans fat", f.trans, " g", 2)}
        ${row("Cholesterol", f.chol, " mg", 0)}
        ${row("Fiber", f.fiber, " g")}
        <tr><th>Calories from saturated fat</th><td>${fmt(c.satPct, 0)}%</td>${serv ? `<td>${fmt(c.satPct, 0)}%</td>` : ""}</tr>
      </tbody>
    </table>
    <p class="src">Source: <a target="_blank" rel="noopener" href="https://fdc.nal.usda.gov/food-details/${f.id}/nutrients">USDA FoodData Central #${f.id}</a> (${f.source})</p>`;
  el.querySelector(".food").textContent = f.desc;
  if (serv) el.querySelector(".serv").textContent = `per ${f.servingLabel} (${fmt(f.servingGrams, 0)} g)`;

  const ul = $("match-list");
  const others = results.filter((r) => r.id !== f.id);
  $("matches").hidden = others.length === 0;
  ul.replaceChildren(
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

  if (record) saveHistory({ q, id: f.id, desc: f.desc, verdict: c.verdict, t: Date.now() });
}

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

load().catch((err) => {
  $("status").textContent = "Could not load food data: " + err.message;
});
