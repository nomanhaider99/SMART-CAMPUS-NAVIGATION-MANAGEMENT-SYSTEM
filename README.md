# Smart Campus Navigation & Management System

A DSA semester project. A campus helper where a student can **walk between buildings, go back, see recently visited places, search places and rooms, and book rooms**. Each feature is powered by a data structure written by hand in `structures.py`.

The project has **two front-ends that share the same logic**:

| Version | Command | What it is |
|---|---|---|
| Console (original) | `python main.py` | Text menu (options 0–9) |
| Website (local) | `python app.py` → opens http://127.0.0.1:8000 | Visual version that draws the data structures live |
| Website (online) | deployed on Vercel | Same website; Python runs **inside the browser** with Pyodide |

The website needs **only Python 3**. Nothing to install (it uses the built-in `http.server`).

## Project files

```
structures.py   Node, LinkedList, Stack, Queue, MinHeap, Graph, linear_search, binary_search, dijkstra
main.py         Console program: data + menu functions                         (unchanged)
campus.py       Web logic: main.py's functions + the SMIU campus graph and route finder
test_routes.py  Route tests: python test_routes.py
app.py          Local web server (standard library only) that calls campus.py
web/            index.html, style.css, app.js: the website (draws the structures)
vercel.json     Vercel build settings          .vercelignore  files Vercel should skip
render.yaml     Render settings (alternative host)
```

`campus.py` imports `structures.py` exactly as `main.py` does. Each function in it (`go_to`, `go_back`, `search_place`, `find_room`, `book_room`, `process_bookings`) has the same logic as the function with the same name in `main.py`. The browser only sends input and draws the result.

**Two ways the same Python runs:**
- **Locally**: `python app.py` runs `campus.py` on your computer and the page talks to it.
- **On Vercel**: there is no Python server, so the page downloads **Pyodide** (Python compiled to WebAssembly) and runs `structures.py` + `campus.py` inside the browser. Each visitor gets their own campus. The page picks the mode automatically; the bottom panel shows which one is active.

## Deploy on Vercel

1. Push this folder to GitHub.
2. On https://vercel.com: **Add New → Project**, then import the repo.
3. Leave the settings alone (`vercel.json` already sets them) and click **Deploy**.

Vercel copies `web/`, `structures.py` and `campus.py` into a static site. No server or database is needed.
Note: the first visit downloads Python (~10 MB, a few seconds). After that it is cached.

## Which data structure does what

| Feature (menu option) | Data structure | Operations used | Time |
|---|---|---|---|
| Show all places (1) | Array / list | index `places[n-1]` | O(1) |
| Search a place (2) | **Linear search** | check every place for the word | O(n) |
| Find room by code (3) | **Binary search** (rooms sorted by code) | halve the range each step | O(log n) |
| Shortest route (website) | **Weighted graph** (adjacency list) + **min-heap** | `dijkstra`, `build_path` | O((V + E) log V) |
| Go to a place (4) | **Stack** + **Linked list** | `back_stack.push`, `recent.remove`, `recent.add_front`, `recent.remove_last` | O(1) / O(n) |
| Go back (5) | **Stack** (LIFO) | `back_stack.pop` | O(1) |
| Recently visited (6) | **Singly linked list** (max 5) | traversal `to_list()` | O(n) |
| Book a room (7) | **Queue** (FIFO, linked) + binary search to validate the code | `enqueue` | O(1) |
| Pending requests (8) | **Queue** | traversal | O(n) |
| Process requests (9) | **Queue** + **linear search** on approved list | `dequeue`, clash check | O(n) per request |

## Campus graph (Navigate tab)

The website uses the real SMIU map and the IT Tower labs and classes as rooms; `main.py` (console) keeps its original sample places and rooms and has no route finder.
Everything is in `campus.py`:

- `NODES`: buildings (at their doors) and the junctions where walkways meet.
- `WALKWAYS`: the edges, as `[from, to, metres]`. `None` means **estimated** from the sketch at 0.25 m per map unit. To use a real distance, replace `None` with the measured metres.
- `TOWER_FLOORS`, `STAIRS_METRES`, `STAIRS_SECONDS`: IT Tower floors and the assumed length and time of one floor of stairs.

The sketch does not show walkways or a scale, so the paths and distances are assumptions to check on site.

## User flow (website)

1. **Start**: run `python app.py`. The browser opens on the **Navigate** tab. You are at *Main Gate*.
2. **Navigate**: choose *From* and *To*, or click a building or an IT Tower floor on the map.
   - **Dijkstra** finds the shortest path. You see the distance, walking time, floors to climb, directions, and the order in which nodes were settled.
   - Tick **Show graph** to see every node and edge weight. Press **Walk this route** to move there.
   - The place you left is **pushed** onto the *Back history* stack.
   - The new place goes to the **head** of the *Recently visited* linked list (a repeat visit moves to the front; more than 5 drops the tail).
   - Each visit is added to **Your trip**: the shortest distance from the last place to the new one, plus a running total. *Go back* counts as a walk too.
3. **Go back**: press **Go back**. The top of the stack is **popped** and you return there.
4. **Search** tab:
   - *Search a place*: type "lab". Every cell lights up one by one (**linear search** checks all 23).
   - *Find a room by code*: click a chip like `LAB-203`. Watch **low / mid / high** shrink (**binary search** finds it in 4 steps). Try `XYZ-9 (missing)` to see "not found".
   - From a result: **Walk here** (navigates) or **Book this room** (jumps to booking with the code filled).
5. **Book Rooms** tab:
   - Enter room code, name, hour (8–17) → **Add request to queue**. It joins the **rear** of the queue.
   - Add two requests for the **same room and hour** (e.g. Ali and Sara, CLASS-301 at 10).
   - Press **Process all requests**: requests leave from the **front** one by one. The first is approved; the second is **rejected** because a linear search of the approved list finds the clash.
   - The **timetable** shows all approved bookings.
6. **How it works** tab: a summary of every structure, its complexity, and the architecture.
7. **Behind the scenes** panel (bottom of every page): the exact Python operations that ran, e.g. `back_stack.push('Main Gate')`.
8. **Reset demo** restores the starting state (useful before presenting).

## How to present it (5-minute script)

**1. The problem (30 s)**
"New students get lost on campus, and room booking is done by hand. Our system helps you move around campus, search places and rooms, and book rooms fairly."

**2. The idea (30 s)**
"We didn't use ready-made libraries for the data structures. We wrote Stack, Queue, Linked List, Linear Search and Binary Search ourselves in `structures.py`, and each feature uses the structure that fits it best."

**3. Live demo, feature → structure (3 min)**
- *Navigate a few places, then Go back*: "This is a **Stack**, last in, first out, exactly like a browser's back button. push and pop are O(1)."
- *Point at Recently visited*: "This is a **Linked List**. New visits are added at the head in O(1). We keep only the last 5, so the tail is removed. Visiting a place again moves it to the front."
- *Search "lab"*: "**Linear search** checks every item, O(n). We need it here because we're matching part of a name, and the list isn't sorted by that."
- *Find LAB-203*: "Rooms are **sorted by code**, so **binary search** checks the middle and discards half each step. 4 steps instead of up to 16. For 1,000 rooms that's about 10 steps instead of 1,000. That's O(log n)."
- *Book two people into the same slot, then Process*: "Requests go into a **Queue**, first come, first served. That's fairness. When processing, we **dequeue** from the front and use linear search to check for a clash with already-approved bookings."

**4. Architecture (30 s)**
"The core logic is in Python. `main.py` is the console version; `app.py` serves the same functions to a website, and the website only draws what the Python structures return."

**5. Close (30 s)**
"Each structure was chosen for a reason: Stack for undo/back, Linked List for a bounded recent history, Queue for fairness, Binary Search for fast lookup in sorted data, Linear Search for flexible matching."

## Likely viva questions

- **Why a stack for "go back"?** The most recent location must come back first, which is LIFO.
- **Why a linked list for recent places instead of a list?** Inserting at the head is O(1) (a Python list `insert(0, x)` is O(n)), and it shows pointer manipulation.
- **Why is the Queue built from nodes and not a list?** `list.pop(0)` is O(n). With `front`/`rear` pointers both enqueue and dequeue are O(1).
- **What does binary search need?** Sorted data. `rooms` is sorted by code. If a new room is added out of order, binary search breaks.
- **Complexity of `remove_last`?** O(n), because a singly linked list must walk to the second-last node. A doubly linked list or a tail pointer could improve it.
- **What happens on a booking clash?** The later request (by queue order) is rejected, and the message says who already holds the slot.
- **Why Dijkstra and not BFS?** BFS finds the fewest edges. Our edges have different lengths in metres, so we need the smallest total weight.
- **How are floors handled?** Each IT Tower floor is a node, and neighbouring floors are joined by a stairs edge, so one algorithm covers walkways and stairs.
- **Possible improvements:** measured walkway distances, a hash map for O(1) room lookup, saving bookings to a file.
