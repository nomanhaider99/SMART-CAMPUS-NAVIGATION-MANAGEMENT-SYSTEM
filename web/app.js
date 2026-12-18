// Smart Campus front-end.
// All decisions (searching, pushing, enqueuing ...) happen in Python (app.py -> structures.py).
// This file only sends the user's input and DRAWS the data structures that come back.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let S = null; // latest state from the server

// Map layout (illustrative positions based on the directions in main.py)
const POS = {
  "Main Gate": [400, 490], "Admin Block": [400, 380], "Library": [180, 380],
  "CS Department": [400, 250], "Lab Block": [610, 250], "Cafeteria": [180, 240],
  "Hostel": [180, 100], "Sports Ground": [400, 100], "Auditorium": [630, 110],
};
const ROADS = [
  ["Main Gate", "Admin Block"], ["Admin Block", "Library"], ["Admin Block", "CS Department"],
  ["CS Department", "Lab Block"], ["Library", "Cafeteria"], ["Cafeteria", "Hostel"],
  ["Hostel", "Sports Ground"], ["Lab Block", "Auditorium"],
];

// ---------------------------------------------------------------- Python engine
// Two ways to run the SAME Python code (campus.py + structures.py):
//   "server"  - `python app.py` is running; we call it with fetch()
//   "browser" - no server (e.g. Vercel); Python runs inside this page via Pyodide
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
let MODE = null;
let callPy = null;

async function detectMode() {
  try {
    const r = await fetch("/api/state", { cache: "no-store" });
    if (r.ok && (r.headers.get("content-type") || "").includes("json")) return "server";
  } catch {}
  return "browser";
}

function loadScript(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error("Could not load " + src));
    document.head.appendChild(s);
  });
}

async function bootPython() {
  setLoading("Downloading Python (first visit only)…");
  await loadScript(PYODIDE + "pyodide.js");
  const py = await loadPyodide({ indexURL: PYODIDE });
  setLoading("Loading structures.py and campus.py…");
  for (const f of ["structures.py", "campus.py"]) {
    const res = await fetch(f, { cache: "no-cache" });
    if (!res.ok) throw new Error("Missing " + f);
    py.FS.writeFile("/home/pyodide/" + f, await res.text());
  }
  py.runPython(`
import sys, json
sys.path.insert(0, "/home/pyodide")
import campus
_campus = campus.Campus()
def _call(action, data):
    return json.dumps(campus.handle(_campus, action, json.loads(data)))
`);
  callPy = py.globals.get("_call");
}

function setLoading(msg) {
  const el = $("#loading");
  if (msg === null) { el.classList.add("done"); return; }
  $("#loadingMsg").textContent = msg;
}

// ---------------------------------------------------------------- API
async function api(path, body) {
  let data;
  if (MODE === "server") {
    const res = await fetch("/api/" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    data = await res.json();
  } else {
    data = JSON.parse(callPy(path, JSON.stringify(body || {})));
  }
  if (data.state) { S = data.state; render(); }
  if (data.ops) logOps(data.ops, data.message);
  return data;
}

// ---------------------------------------------------------------- UI helpers
let toastTimer;
function toast(msg, ok = true) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast show" + (ok ? "" : " bad");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), 2600);
}

function logOps(ops, message) {
  const ol = $("#opsLog");
  ol.querySelectorAll(".fresh").forEach((li) => li.classList.remove("fresh"));
  const items = [...ops.map((o) => `<li class="fresh">${esc(o)}</li>`)];
  if (message) items.push(`<li class="msg fresh">${esc(message)}</li>`);
  ol.insertAdjacentHTML("afterbegin", items.join(""));
}

// ---------------------------------------------------------------- render everything
function render() {
  $("#herePill").textContent = S.current;
  $("#hereName").textContent = S.current;
  $("#hereInfo").textContent = S.current_info;
  $("#backBtn").disabled = S.back_stack.length === 0;
  renderMap();
  renderPlaces();
  renderStack();
  renderList();
  renderQueue();
  renderTimetable();
  renderRoomHelpers();
}

function renderMap() {
  const svg = $("#map");
  const trees = [[90, 470], [120, 500], [700, 470], [740, 500], [720, 380], [70, 200], [290, 170], [520, 170], [770, 230], [520, 470], [280, 470], [60, 60], [770, 40]]
    .map(([x, y]) => `<circle class="tree" cx="${x}" cy="${y}" r="${14 + ((x + y) % 9)}"/>`).join("");
  const roads = ROADS.map(([a, b]) => `<line class="path" x1="${POS[a][0]}" y1="${POS[a][1]}" x2="${POS[b][0]}" y2="${POS[b][1]}"/>`).join("");
  const prev = S.back_stack[S.back_stack.length - 1];
  const trail = prev ? `<line class="trail" x1="${POS[prev][0]}" y1="${POS[prev][1]}" x2="${POS[S.current][0]}" y2="${POS[S.current][1]}"/>` : "";
  const blds = S.places.map((p, i) => {
    const [x, y] = POS[p[0]] || [400, 270];
    const w = Math.max(110, p[0].length * 8.2 + 34);
    const cls = p[0] === S.current ? "current" : S.recent.includes(p[0]) ? "recent" : "";
    return `<g class="bld ${cls}" data-n="${i + 1}" tabindex="0" role="button" aria-label="Go to ${esc(p[0])}">
      <title>${esc(p[0])}: ${esc(p[1])}</title>
      <rect x="${x - w / 2}" y="${y - 22}" width="${w}" height="44" rx="10"/>
      <text class="num" x="${x - w / 2 + 10}" y="${y + 4}">${i + 1}</text>
      <text x="${x + 6}" y="${y + 5}" text-anchor="middle">${esc(p[0])}</text>
    </g>`;
  }).join("");
  const [cx, cy] = POS[S.current];
  const pin = `<g transform="translate(${cx},${cy - 34})"><path class="pin" d="M0 0c-7-9-11-14-11-19a11 11 0 1 1 22 0c0 5-4 10-11 19Z"/><circle cx="0" cy="-19" r="4" fill="#fff"/></g>`;
  svg.innerHTML = trees + roads + trail + blds + pin;
}

function renderPlaces() {
  $("#placeList").innerHTML = S.places.map((p, i) => `
    <div class="place ${p[0] === S.current ? "current" : ""}">
      <span class="n">${i + 1}</span>
      <div><b>${esc(p[0])}</b><small>${esc(p[1])}</small></div>
      ${p[0] === S.current ? '<span class="ds-tag">here</span>' : `<button class="btn small go-btn" data-n="${i + 1}">Go</button>`}
    </div>`).join("");
}

function renderStack() {
  const items = S.back_stack;
  $("#stackViz").innerHTML = items.length
    ? items.slice().reverse().map((p, i) => `<div class="s-item ${i === 0 ? "top" : ""}">${esc(p)}<small>${i === 0 ? "← top" : "[" + (items.length - 1 - i) + "]"}</small></div>`).join("")
    : '<div class="empty">empty: nowhere to go back to</div>';
}

function renderList() {
  const items = S.recent;
  $("#listViz").innerHTML = items.length
    ? `<span class="ptr">head →</span>` + items.map((p) => `<div class="node"><span class="val">${esc(p)}</span><span class="nxt"></span></div><span class="arrow">→</span>`).join("") + `<span class="none">None</span>`
    : '<div class="empty">head → None (nothing visited yet)</div>';
}

function renderQueue() {
  const items = S.queue;
  $("#queueViz").innerHTML = items.length
    ? `<div class="q-end"><span class="ptr">front</span><span class="ptr">↓ next out</span></div>` +
      items.map((r, i) => `<div class="node"><span class="val">${esc(r[0] || "(no name)")}<small>${esc(r[1])} @ ${r[2]}:00</small></span><span class="nxt"></span></div>${i < items.length - 1 ? '<span class="arrow">→</span>' : ""}`).join("") +
      `<div class="q-end"><span class="ptr">rear</span><span class="ptr">new in ↑</span></div>`
    : '<div class="empty">no pending requests</div>';
  $("#processBtn").disabled = items.length === 0;
}

function renderTimetable() {
  const hours = Array.from({ length: 10 }, (_, i) => 8 + i);
  const head = `<tr><th>Room</th>${hours.map((h) => `<th class="h">${h}:00</th>`).join("")}</tr>`;
  const rows = S.rooms.map((r) => {
    const cells = hours.map((h) => {
      const b = S.approved.find((a) => a[1] === r[0] && a[2] === h);
      return b ? `<td class="booked" title="${esc(b[0])}">${esc(b[0] || "✓")}</td>` : "<td></td>";
    }).join("");
    return `<tr><th class="room">${esc(r[0])}<small>${esc(r[1])} · ${r[2]} seats</small></th>${cells}</tr>`;
  }).join("");
  $("#timetable").innerHTML = head + rows;
}

let roomHelpersDone = false;
function renderRoomHelpers() {
  if (roomHelpersDone) return;
  roomHelpersDone = true;
  $("#roomCodes").innerHTML = S.rooms.map((r) => `<option value="${esc(r[0])}">${esc(r[1])}</option>`).join("");
  $("#roomChips").innerHTML = S.rooms.map((r) => `<button type="button" class="chip" data-code="${esc(r[0])}">${esc(r[0])}</button>`).join("") +
    `<button type="button" class="chip" data-code="XYZ-9">XYZ-9 (missing)</button>`;
  $("#binaryViz").innerHTML = roomCells();
  $("#linearViz").innerHTML = placeCells();
}
const roomCells = () => S.rooms.map((r, i) => `<div class="cell"><span class="idx">${i}</span>${esc(r[0])}</div>`).join("");
const placeCells = () => S.places.map((p, i) => `<div class="cell"><span class="idx">${i}</span>${esc(p[0])}</div>`).join("");

// ---------------------------------------------------------------- actions
async function goTo(n) {
  const r = await api("go_to", { n });
  toast(r.ok ? `${r.message}: ${r.detail}` : r.message, r.ok);
}

async function goBack() {
  const r = await api("go_back", {});
  toast(r.message, r.ok);
}

// Linear search with a step-by-step scan animation
let searchRun = 0;
async function searchPlace(word) {
  const run = ++searchRun;
  const r = await api("search_place", { word });
  const viz = $("#linearViz");
  viz.innerHTML = placeCells();
  $("#searchResults").innerHTML = "";
  $("#linearNote").textContent = "Checking every place from index 0…";
  const cells = [...viz.children];
  for (let i = 0; i < cells.length; i++) {
    if (run !== searchRun) return;
    cells[i].classList.add(r.trace.matches.includes(i) ? "hit" : "checked");
    await sleep(110);
  }
  $("#linearNote").innerHTML = `Linear search compared <b>${r.trace.checked}</b> of ${S.places.length} places, so it always scans the whole list. Matches at index: <code>${JSON.stringify(r.trace.matches)}</code>`;
  $("#searchResults").innerHTML = r.ok
    ? r.results.map((p) => {
        const n = S.places.findIndex((q) => q[0] === p[0]) + 1;
        return `<div class="result"><b>${esc(p[0])}</b><small>${esc(p[1])}</small>
          ${p[0] === S.current ? '<small>You are here</small>' : `<button class="btn small go go-btn" data-n="${n}">Walk here →</button>`}</div>`;
      }).join("")
    : `<div class="result miss"><b>no place found</b><small>Try a shorter word, like “block”.</small></div>`;
}

// Binary search with low / mid / high animation
let roomRun = 0;
async function findRoom(code) {
  const run = ++roomRun;
  const r = await api("find_room", { code });
  const viz = $("#binaryViz");
  const stepsEl = $("#binarySteps");
  viz.innerHTML = roomCells();
  stepsEl.innerHTML = "";
  $("#roomResult").innerHTML = "";
  const cells = [...viz.children];
  for (const [k, st] of r.trace.steps.entries()) {
    if (run !== roomRun) return;
    cells.forEach((c, i) => {
      c.classList.remove("mid");
      c.classList.toggle("out", i < st.low || i > st.high);
      c.querySelector(".mark")?.remove();
      const m = [i === st.low && "L", i === st.mid && "M", i === st.high && "H"].filter(Boolean).join(" ");
      if (m) c.insertAdjacentHTML("beforeend", `<span class="mark">${m}</span>`);
    });
    cells[st.mid].classList.add(st.decision === "found" ? "found" : "mid");
    const why = st.decision === "found" ? "match! ✔"
      : st.decision === "go right" ? `"${st.value}" &lt; "${esc(r.trace.target)}" → search right half`
      : `"${st.value}" &gt; "${esc(r.trace.target)}" → search left half`;
    stepsEl.insertAdjacentHTML("beforeend", `<li><b>Step ${k + 1}:</b> low=${st.low}, high=${st.high}, mid=<code>(${st.low}+${st.high})//2 = ${st.mid}</code> → ${why}</li>`);
    await sleep(800);
  }
  if (run !== roomRun) return;
  if (r.ok) {
    cells.forEach((c) => c.querySelector(".mark")?.remove());
    stepsEl.insertAdjacentHTML("beforeend", `<li>Found in <b>${r.trace.steps.length}</b> step(s). A linear scan could need up to ${S.rooms.length}.</li>`);
    const n = S.places.findIndex((p) => p[0] === r.room[1]) + 1;
    $("#roomResult").innerHTML = `<div class="result"><b>${esc(r.room[0])}</b><small>${esc(r.message)}</small>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${r.room[1] === S.current ? "" : `<button class="btn small go go-btn" data-n="${n}">Walk to ${esc(r.room[1])} →</button>`}
        <button class="btn small go" data-book="${esc(r.room[0])}">Book this room</button>
      </div></div>`;
  } else {
    cells.forEach((c) => { c.classList.add("out"); c.querySelector(".mark")?.remove(); });
    stepsEl.insertAdjacentHTML("beforeend", `<li>low &gt; high → the search space is empty, so <b>room not found</b> (returns -1).</li>`);
    $("#roomResult").innerHTML = `<div class="result miss"><b>room not found</b><small>Codes are like CS-101, LIB-1, AUD-1.</small></div>`;
  }
}

async function bookRoom(e) {
  e.preventDefault();
  const r = await api("book_room", { code: $("#bookCode").value, name: $("#bookName").value, hour: $("#bookHour").value });
  toast(r.message, r.ok);
  if (r.ok) { $("#bookName").value = ""; $("#bookHour").value = ""; }
}

async function processBookings() {
  const before = S.queue.slice();
  const btn = $("#processBtn");
  btn.disabled = true;
  const r = await api("process_bookings", {});
  const log = $("#processLog");
  log.innerHTML = "";
  if (!r.ok) { toast(r.message, false); return; }
  // replay: show the queue shrinking one dequeue at a time
  const saved = S.queue;
  for (let i = 0; i < r.log.length; i++) {
    S.queue = before.slice(i + 1);
    renderQueue();
    const L = r.log[i];
    log.insertAdjacentHTML("beforeend", `<li class="${L.status}">${L.status === "approved" ? "✔" : "✖"} ${esc(L.text)}</li>`);
    await sleep(500);
  }
  S.queue = saved;
  renderQueue();
  toast(r.message);
}

// ---------------------------------------------------------------- wiring
document.addEventListener("click", (e) => {
  const go = e.target.closest(".go-btn, .bld");
  if (go) return goTo(Number(go.dataset.n));
  const chip = e.target.closest(".chip");
  if (chip) { $("#roomInput").value = chip.dataset.code; return findRoom(chip.dataset.code); }
  const book = e.target.closest("[data-book]");
  if (book) { $("#bookCode").value = book.dataset.book; showView("book"); $("#bookName").focus(); return; }
  const tab = e.target.closest(".tab");
  if (tab) return showView(tab.dataset.view);
});
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.closest?.(".bld")) { e.preventDefault(); goTo(Number(e.target.closest(".bld").dataset.n)); }
});

function showView(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  history.replaceState(null, "", "#" + name);
  try { localStorage.setItem("sc-view", name); } catch {}
}

$("#backBtn").addEventListener("click", goBack);
$("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); searchPlace($("#searchInput").value); });
$("#roomForm").addEventListener("submit", (e) => { e.preventDefault(); findRoom($("#roomInput").value); });
$("#bookForm").addEventListener("submit", bookRoom);
$("#processBtn").addEventListener("click", processBookings);
$("#resetBtn").addEventListener("click", async () => {
  await api("reset", {});
  $("#processLog").innerHTML = ""; $("#searchResults").innerHTML = ""; $("#roomResult").innerHTML = "";
  $("#binarySteps").innerHTML = ""; $("#linearNote").textContent = "";
  $("#binaryViz").innerHTML = roomCells(); $("#linearViz").innerHTML = placeCells();
  $("#opsLog").innerHTML = "";
  toast("Demo reset to the starting state");
});

// theme
function applyTheme(t) { if (t) document.documentElement.dataset.theme = t; }
try { applyTheme(localStorage.getItem("sc-theme")); } catch {}
$("#themeBtn").addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  applyTheme(next);
  try { localStorage.setItem("sc-theme", next); } catch {}
});

// start
(async () => {
  let v = location.hash.slice(1);
  try { v = v || localStorage.getItem("sc-view"); } catch {}
  if (v && document.getElementById("view-" + v)) showView(v);
  try {
    MODE = await detectMode();
    if (MODE === "browser") await bootPython();
  } catch (err) {
    setLoading("Could not start Python: " + err.message + ". Check your internet connection and refresh.");
    return;
  }
  S = await api("state");
  render();
  setLoading(null);
  $("#engine").textContent = MODE === "server" ? "Python: local server (app.py)" : "Python: running in your browser (Pyodide)";
  logOps([], `SMART CAMPUS ready. current = '${S.current}'`);
})();
