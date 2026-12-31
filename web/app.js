// Smart Campus front-end.
// All decisions (searching, pushing, enqueuing ...) happen in Python (app.py -> structures.py).
// This file only sends the user's input and DRAWS the data structures that come back.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let S = null; // latest state from the server

// Building shapes, copied from the SMIU campus sketch: [x, y, width, height, label lines].
// Doors, walkways and distances are NOT here: they are the graph in campus.py.
const SHAPES = {
  "Main Gate": [522, 428, 76, 24, ["Main Gate"]],
  "Admin Office": [474, 290, 55, 78, ["Admin", "Office"]],
  "Talpur House": [330, 290, 138, 82, ["Talpur House"]],
  "Masjid 1": [240, 66, 66, 70, ["Masjid 1"]],
  "Masjid 2": [238, 167, 63, 43, ["Masjid 2"]],
  "Main Building": [60, 92, 140, 90, ["Main Building"]],
  "Library One": [118, 297, 94, 76, ["Library One"]],
  "GRC": [545, 66, 76, 110, ["GRC"]],
  "Cafeteria": [630, 104, 88, 62, ["Cafeteria"]],
  "Abandoned Building": [726, 146, 92, 74, ["Abandoned", "Building"]],
  "SMIU School": [672, 282, 118, 106, ["SMIU School"]],
  "Youth Development Center": [802, 282, 146, 120, ["Youth", "Development", "Center"], "Indoor sports area"],
  "SMIU Model School": [965, 232, 156, 150, ["SMIU Model", "School"]],
  "IT Tower": [832, 62, 120, 120, ["IT Tower"], "Ground + 6 floors"],
};
const FLOOR = { x: 985, y: 8, w: 250, h: 27, shaft: 1000 };  // IT Tower floor-by-floor drawing
let plan = null;       // { route, walked } currently drawn on the map
let lastPlace = null;  // current location at the previous redraw
let walking = false;   // true while the pin is moving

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
  renderPlanner();
  renderPlaces();
  renderTrip();
  renderStack();
  renderList();
  renderQueue();
  renderTimetable();
  renderRoomHelpers();
}

// Where a graph node sits on the drawing
const floorOf = (name) => S.floors.indexOf(name);
const floorY = (f) => FLOOR.y + (S.floors.length - 1 - f) * FLOOR.h + FLOOR.h / 2;
const placeNo = (name) => S.places.findIndex((p) => p[0] === name) + 1;
const pointOf = (name) => (floorOf(name) > 0 ? [FLOOR.shaft, floorY(floorOf(name))] : S.nodes[name]);
// The way from the IT Tower door to the bottom of its stairs
const towerLink = () => [S.nodes["IT Tower"], [880, 200], [972, 200], [972, floorY(0)], [FLOOR.shaft, floorY(0)]];

function edgePoints(a, b) {
  if (floorOf(a) === 0 && floorOf(b) === 1) return [...towerLink(), pointOf(b)];
  if (floorOf(a) === 1 && floorOf(b) === 0) return [pointOf(a), ...towerLink().reverse()];
  return [pointOf(a), pointOf(b)];
}
const toPath = (pts) => "M" + pts.map((p) => p.join(" ")).join("L");
const routePath = (r) => toPath(r.legs.flatMap((l) => edgePoints(l.from, l.to)));

function renderPlanner() {
  const from = $("#fromSel"), to = $("#toSel");
  if (!from.options.length) {
    const opt = (p) => `<option value="${placeNo(p[0])}">${esc(p[0])}${floorOf(p[0]) > 0 ? ` (floor ${floorOf(p[0])})` : ""}</option>`;
    const groups = `<optgroup label="Buildings and areas">${S.places.filter((p) => floorOf(p[0]) < 1).map(opt).join("")}</optgroup>` +
      `<optgroup label="Inside IT Tower">${S.places.filter((p) => floorOf(p[0]) > 0).map(opt).join("")}</optgroup>`;
    from.innerHTML = groups;
    to.innerHTML = `<option value="">Choose a destination</option>` + groups;
    from.value = placeNo(S.current);
  }
  // If we moved (even from another window), "From" follows our real location
  if (lastPlace && lastPlace !== S.current && from.value === String(placeNo(lastPlace))) from.value = placeNo(S.current);
  lastPlace = S.current;
  renderMap();
  renderRoute();
}

function renderMap() {
  const from = Number($("#fromSel").value), to = Number($("#toSel").value);
  const roads = S.edges.filter((e) => e[3] === "walk").map(([a, b]) => `<path class="path" d="${toPath(edgePoints(a, b))}"/>`).join("") +
    `<path class="path stairs" d="${toPath(towerLink())}"/>`;
  const ground = `<rect class="ground" x="345" y="60" width="186" height="172" rx="12"/>`;

  const open = (name, shape, label) => bld(name, "open", shape + label);
  function bld(name, extra, inner) {
    const n = placeNo(name);
    const cls = [extra, n === to ? "to" : n === from ? "from" : S.recent.includes(name) ? "recent" : ""].join(" ");
    return `<g class="bld ${cls}" data-n="${n}" tabindex="0" role="button" aria-label="Route to ${esc(name)}">
      <title>${esc(name)}: ${esc(S.places[n - 1][1])}</title>${inner}</g>`;
  }
  const text = (x, y, s, cls = "", anchor = "middle") => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${esc(s)}</text>`;

  const buildings = Object.entries(SHAPES).map(([name, [x, y, w, h, lines, note]]) => {
    const rows = lines.length + (note ? 1 : 0);
    const top = y + h / 2 - (rows - 1) * 8 + 4.5;
    return bld(name, "", `<rect class="shape" x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/>` +
      lines.map((l, i) => text(x + w / 2, top + i * 16, l)).join("") +
      (note ? text(x + w / 2, top + lines.length * 16 + 1, note, "minor") : ""));
  }).join("");
  const areas = open("Garden", `<rect class="shape" x="12" y="228" width="112" height="86" rx="22"/>`, text(68, 276, "Garden")) +
    open("Sitting Area", `<circle class="shape" cx="272" cy="250" r="37"/>`, text(272, 230, "Sitting") + text(272, 245, "Area")) +
    open("Ground + Parking", `<rect class="shape" x="372" y="82" width="126" height="34" rx="9"/>`, text(435, 104, "Ground + Parking"));
  const gates = `<rect class="gate" x="404" y="228" width="32" height="8" rx="3"/><rect class="gate" x="527" y="186" width="8" height="32" rx="3"/>` +
    text(446, 225, "Gate", "minor", "start") + text(522, 184, "Gate", "minor", "end") + text(594, 384, "Entrance", "minor", "start");

  const floors = S.floors.map((name, f) => {
    const y = floorY(f) - FLOOR.h / 2;
    return bld(name, "floor", `<rect class="shape" x="${FLOOR.x}" y="${y + 1}" width="${FLOOR.w}" height="${FLOOR.h - 2}" rx="4"/>` +
      text(FLOOR.shaft + 26, y + 18, f === 0 ? "G" : f, "floor-no") + text(FLOOR.shaft + 44, y + 18, f === 0 ? "Admin and faculty offices" : name, "", "start"));
  }).join("") + `<path class="path stairs" style="pointer-events:none" d="M${FLOOR.shaft} ${floorY(0)}V${floorY(6)}"/>`;

  let overlay = "";
  if (plan) {
    const [gx, gy] = pointOf(plan.route.to);
    overlay = `<path id="routeLine" class="route ${plan.walked ? "walked" : ""}" d="${routePath(plan.route)}"/>` +
      (plan.walked ? "" : `<circle class="goal" cx="${gx}" cy="${gy}" r="7"/>`);
  }
  if ($("#graphToggle").checked) {
    overlay += S.edges.map(([a, b, m]) => {
      const [[x1, y1], [x2, y2]] = [pointOf(a), pointOf(b)];
      if (floorOf(a) >= 0 && floorOf(b) >= 0) return "";
      const flat = Math.abs(y1 - y2) < Math.abs(x1 - x2);
      return `<text class="g-w" x="${(x1 + x2) / 2 + (flat ? 0 : 6)}" y="${(y1 + y2) / 2 + (flat ? -10 : 4)}" text-anchor="${flat ? "middle" : "start"}">${m}</text>`;
    }).join("") + [...Object.keys(S.nodes), ...S.floors.slice(1)].map((n) => {
      const [x, y] = pointOf(n);
      return `<circle class="g-node" cx="${x}" cy="${y}" r="4.5"/>`;
    }).join("");
  }
  const [px, py] = pointOf(S.current);
  const pin = `<g id="pin" class="pin-g" transform="translate(${px},${py})"><path class="pin" d="M0 0c-7-9-11-14-11-19a11 11 0 1 1 22 0c0 5-4 10-11 19Z"/><circle cx="0" cy="-19" r="4" fill="#fff"/></g>`;
  const focused = document.activeElement?.closest?.("#map .bld");
  const refocus = focused && `.bld[data-n="${focused.dataset.n}"]${focused.classList.contains("floor") ? ".floor" : ""}`;
  $("#map").innerHTML = ground + roads + areas + buildings + floors + gates + overlay + pin;
  if (refocus) $("#map").querySelector(refocus)?.focus();     // redrawing must not lose keyboard focus
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
function duration(sec) {
  return sec < 60 ? "Under 1 min" : `About ${Math.round(sec / 60)} min`;
}
function floorsText(r) {
  if (r.up) return [`${r.up} up`, "Floors to climb"];
  if (r.down) return [`${r.down} down`, "Floors to descend"];
  return ["None", "Floors to climb"];
}
const TURN_ICON = {
  start: "M12 20V5m-6 6 6-6 6 6", left: "M19 20v-7a3 3 0 0 0-3-3H5m5-5-5 5 5 5", right: "M5 20v-7a3 3 0 0 1 3-3h11m-5-5 5 5-5 5",
  up: "M3 20h5v-5h5v-5h5V5h3", down: "M3 5h3v5h5v5h5v5h5",
};
function stepText(s) {
  const to = `<b>${esc(s.to)}</b>`;
  if (s.kind === "stairs") return `Take the stairs ${s.turn} ${plural(s.floors, "floor")} to ${to}`;
  if (s.turn === "start") return `From ${esc(s.at)}, walk to ${to}`;
  return `Turn ${s.turn} at ${esc(s.at)}, walk to ${to}`;
}

function renderRoute() {
  const box = $("#routeSummary");
  $("#stepsCard").hidden = $("#traceCard").hidden = !plan;
  if (!plan) {
    box.innerHTML = `<span class="muted">Choose a destination to see the distance, walking time and floors to climb.</span>`;
    return;
  }
  const r = plan.route;
  const [floors, floorLabel] = floorsText(r);
  const stat = (value, label) => `<div class="stat"><b>${value}</b><small>${label}</small></div>`;
  const action = plan.walked ? `<span class="muted">You are here. Choose your next place.</span>`
    : r.from === S.current ? `<button type="button" class="btn primary" id="walkBtn">Walk this route</button>`
    : r.to === S.current ? `<span class="muted">You are already at ${esc(r.to)}</span>`
    : `<button type="button" class="btn" id="fromHereBtn">Start from my location</button>`;
  const label = plan.walked ? `${esc(r.from)} to ${esc(r.to)}` : "Shortest distance";
  box.innerHTML = stat(`${r.metres} m`, label + (r.stairs_metres ? `, ${r.stairs_metres} m on stairs` : "")) +
    stat(duration(r.seconds), "Walking time") + stat(floors, floorLabel) +
    (plan.walked ? stat(`${S.trip_metres} m`, "Trip total") : "") + `<div class="walk">${action}</div>`;

  $("#routeSteps").innerHTML = r.steps.map((s) => `<li>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TURN_ICON[s.turn]}" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <span>${stepText(s)}</span><span class="m">${s.metres} m</span></li>`).join("");
  $("#traceTable").innerHTML = `<tr><th>Order</th><th>Node settled</th><th>Distance</th><th>Came from</th></tr>` +
    r.trace.map((t, i) => `<tr class="${r.path.includes(t.node) ? "on" : ""}"><td>${i + 1}</td><td>${esc(t.node)}</td><td>${t.metres} m</td><td>${esc(t.prev || "start")}</td></tr>`).join("");
}

function renderPlaces() {
  $("#placeList").innerHTML = S.places.map((p, i) => `
    <div class="place ${p[0] === S.current ? "current" : ""}">
      <span class="n">${i + 1}</span>
      <div><b>${esc(p[0])}</b><small>${esc(p[1])}</small></div>
      ${p[0] === S.current ? '<span class="ds-tag">here</span>' : `<button class="btn small route-btn" data-n="${i + 1}" aria-label="Route to ${esc(p[0])}">${S.distances[p[0]]} m</button>`}
    </div>`).join("");
}

// Every walk so far, newest first, with the distance from the last place
function renderTrip() {
  const legs = S.trip;
  $("#tripList").innerHTML = legs.length
    ? legs.map((l, i) => `<li><span>${i + 1}. ${esc(l.from)} → ${esc(l.to)}<small>${duration(l.seconds)}${l.up ? `, ${plural(l.up, "floor")} up` : ""}${l.down ? `, ${plural(l.down, "floor")} down` : ""}</small></span><b>${l.metres} m</b></li>`).reverse().join("")
    : '<li class="empty">No walks yet. Your first one starts here.</li>';
  $("#tripTotal").hidden = !legs.length;
  $("#tripTotal").innerHTML = `<span>Total for ${plural(legs.length, "walk")}</span><b>${S.trip_metres} m</b>`;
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
    return `<tr><th class="room">${esc(r[0])}<small>${esc(r[2])}</small></th>${cells}</tr>`;
  }).join("");
  $("#timetable").innerHTML = head + rows;
}

let roomHelpersDone = false;
function renderRoomHelpers() {
  if (roomHelpersDone) return;
  roomHelpersDone = true;
  $("#roomCodes").innerHTML = S.rooms.map((r) => `<option value="${esc(r[0])}">${esc(r[2])}</option>`).join("");
  $("#roomChips").innerHTML = S.rooms.map((r) => `<button type="button" class="chip" data-code="${esc(r[0])}">${esc(r[0])}</button>`).join("") +
    `<button type="button" class="chip" data-code="XYZ-9">XYZ-9 (missing)</button>`;
  $("#binaryViz").innerHTML = roomCells();
  $("#linearViz").innerHTML = placeCells();
}
const roomCells = () => S.rooms.map((r, i) => `<div class="cell"><span class="idx">${i}</span>${esc(r[0])}</div>`).join("");
const placeCells = () => S.places.map((p, i) => `<div class="cell"><span class="idx">${i}</span>${esc(p[0])}</div>`).join("");

// ---------------------------------------------------------------- actions
// Ask Python for the shortest route between the two chosen places
let routeRun = 0;
async function findRoute() {
  const from = $("#fromSel").value, to = $("#toSel").value;
  const run = ++routeRun;
  plan = null;
  if (!to) return renderPlanner();
  const r = await api("find_route", { from, to });
  if (run !== routeRun) return;      // a newer choice was made meanwhile
  if ($("#fromSel").value !== from) return findRoute();   // our location changed: measure from there
  if (r.ok) plan = { route: r.route, walked: false };
  else toast(r.message, false);
  renderPlanner();
}

function setDestination(n) {
  if (walking) return;
  $("#toSel").value = n;
  return findRoute();
}

// After a move: start from the new place and keep the walked route visible
function showMove(route) {
  routeRun++;
  plan = { route, walked: true };
  $("#fromSel").value = placeNo(S.current);
  $("#toSel").value = "";
  renderPlanner();
}

async function walkRoute() {
  if (!plan || walking) return;
  walking = true;
  const controls = [$("#walkBtn"), $("#fromSel"), $("#toSel")];
  controls.forEach((c) => (c.disabled = true));
  const line = $("#routeLine"), pin = $("#pin");
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const total = line.getTotalLength();
    const time = Math.min(3200, 700 + total * 2.5);
    const start = performance.now();
    while (true) {
      const t = Math.min(1, (performance.now() - start) / time);
      const p = line.getPointAtLength(total * t);
      pin.setAttribute("transform", `translate(${p.x},${p.y})`);
      if (t === 1) break;
      await sleep(16);
    }
  }
  try { await goTo(placeNo(plan.route.to)); } finally {
    walking = false;
    controls.forEach((c) => (c.disabled = false));
  }
}

async function goTo(n) {
  const r = await api("go_to", { n });
  if (r.ok) showMove(r.route);
  toast(r.ok ? `${r.message}: ${r.detail}` : r.message, r.ok);
}

async function goBack() {
  if (walking) return;
  const r = await api("go_back", {});
  if (r.ok) showMove(r.route);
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
    : `<div class="result miss"><b>no place found</b><small>Try a shorter word, like “masjid”.</small></div>`;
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
        ${r.room[1] === S.current || !n ? "" : `<button class="btn small go go-btn" data-n="${n}">Walk to ${esc(r.room[1])} →</button>`}
        <button class="btn small go" data-book="${esc(r.room[0])}">Book this room</button>
      </div></div>`;
  } else {
    cells.forEach((c) => { c.classList.add("out"); c.querySelector(".mark")?.remove(); });
    stepsEl.insertAdjacentHTML("beforeend", `<li>low &gt; high → the search space is empty, so <b>room not found</b> (returns -1).</li>`);
    $("#roomResult").innerHTML = `<div class="result miss"><b>room not found</b><small>Codes are like LAB-201 or CLASS-301.</small></div>`;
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
  const go = e.target.closest(".go-btn");
  if (go) return walking ? undefined : goTo(Number(go.dataset.n));
  const dest = e.target.closest(".route-btn, .bld");
  if (dest) {
    setDestination(dest.dataset.n);
    if (dest.matches(".route-btn")) $(".map-card").scrollIntoView({ block: "start", behavior: "smooth" });
    return;
  }
  if (e.target.closest("#walkBtn")) return walkRoute();
  if (e.target.closest("#fromHereBtn")) { $("#fromSel").value = placeNo(S.current); return findRoute(); }
  const chip = e.target.closest(".chip");
  if (chip) { $("#roomInput").value = chip.dataset.code; return findRoom(chip.dataset.code); }
  const book = e.target.closest("[data-book]");
  if (book) { $("#bookCode").value = book.dataset.book; showView("book"); $("#bookName").focus(); return; }
  const tab = e.target.closest(".tab");
  if (tab) return showView(tab.dataset.view);
});
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.closest?.(".bld")) { e.preventDefault(); setDestination(e.target.closest(".bld").dataset.n); }
});

function showView(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  history.replaceState(null, "", "#" + name);
  try { localStorage.setItem("sc-view", name); } catch {}
}

$("#backBtn").addEventListener("click", goBack);
$("#routeForm").addEventListener("submit", (e) => e.preventDefault());
$("#fromSel").addEventListener("change", () => { if (!walking) findRoute(); });
$("#toSel").addEventListener("change", () => { if (!walking) findRoute(); });
$("#swapBtn").addEventListener("click", () => {
  if (walking || !$("#toSel").value) return;
  [$("#fromSel").value, $("#toSel").value] = [$("#toSel").value, $("#fromSel").value];
  findRoute();
});
$("#graphToggle").addEventListener("change", renderMap);
$("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); searchPlace($("#searchInput").value); });
$("#roomForm").addEventListener("submit", (e) => { e.preventDefault(); findRoom($("#roomInput").value); });
$("#bookForm").addEventListener("submit", bookRoom);
$("#processBtn").addEventListener("click", processBookings);
$("#resetBtn").addEventListener("click", async () => {
  if (walking) return;
  plan = null; routeRun++;
  $("#toSel").value = "";
  await api("reset", {});
  $("#fromSel").value = placeNo(S.current);
  renderPlanner();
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
