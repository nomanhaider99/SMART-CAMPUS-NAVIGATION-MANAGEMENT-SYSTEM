"""
SMART CAMPUS - business logic for the website
=============================================

Same menu functions as main.py, but instead of print()/input() they receive
values and RETURN the result (as a dict), so a website can show it.

The website uses the real SMIU campus map and adds one feature main.py does not
have: the campus is a weighted GRAPH and Dijkstra finds the shortest route.

This file is used in two places:
  * app.py      - local Python web server   (python app.py)
  * the browser - on Vercel, Python runs inside the page with Pyodide

Extra "trace"/"ops" info is collected only so the website can draw what
happened. It is gathered through the lambdas passed to the searches, so the
search code itself is untouched.
"""

import math

from structures import (LinkedList, Stack, Queue, Graph, linear_search, binary_search,
                        dijkstra, build_path)

# ---------------------------------------------------------------------------
# Campus data (from the SMIU campus sketch)
# ---------------------------------------------------------------------------
PLACES = [
    ["Main Gate", "Entry point of the campus"],
    ["Admin Office", "Beside the entrance walkway"],
    ["Talpur House", "Next to the Admin Office, facing the ground"],
    ["Ground + Parking", "Centre of the campus, entered through two gates"],
    ["Sitting Area", "West end of the front corridor"],
    ["Masjid 1", "West of the ground, upper side"],
    ["Masjid 2", "West of the ground, near the Sitting Area"],
    ["Main Building", "Behind the two masjids"],
    ["Library One", "Beside the Garden"],
    ["Garden", "West end of the campus"],
    ["GRC", "Right of the ground, near the side gate"],
    ["Cafeteria", "Next to GRC"],
    ["Abandoned Building", "Next to the Cafeteria"],
    ["SMIU School", "Opposite the Abandoned Building"],
    ["Youth Development Center", "Has the indoor sports area"],
    ["SMIU Model School", "East end of the campus"],
    ["IT Tower", "Ground floor: Admin, Instructor and Coordinator offices"],
    ["IT Library", "IT Tower, 1st floor"],
    ["Labs 201-204", "IT Tower, 2nd floor"],
    ["Classes 301-304", "IT Tower, 3rd floor"],
    ["Classes 401-404", "IT Tower, 4th floor"],
    ["Classes 501-504", "IT Tower, 5th floor"],
    ["FYP & Conference Rooms", "IT Tower, 6th floor"],
]

# --- GRAPH NODES: name -> (x, y) on the map. A building's point is its door.
NODES = {
    "Main Gate": (560, 428), "Admin Office": (529, 330), "Talpur House": (420, 290),
    "Ground + Parking": (435, 145), "Sitting Area": (272, 255), "Masjid 1": (306, 102),
    "Masjid 2": (301, 188), "Main Building": (200, 152), "Library One": (165, 297),
    "Garden": (124, 255), "GRC": (560, 176), "Cafeteria": (670, 166),
    "Abandoned Building": (750, 220), "SMIU School": (750, 282),
    "Youth Development Center": (880, 282), "SMIU Model School": (965, 255),
    "IT Tower": (880, 182),
    # junctions: points where walkways meet (not destinations)
    "Entrance": (560, 330), "Main Crossing": (560, 255), "Side Gate Path": (560, 202),
    "Side Gate": (531, 202), "Front Corridor": (420, 255), "Ground Gate": (420, 232),
    "West Lane": (328, 255), "Masjid 2 Corner": (328, 188), "Masjid Passage": (328, 152),
    "Masjid 1 Corner": (328, 102), "Main Building Corner": (220, 152),
    "Garden Walk": (220, 255), "Library Turn": (165, 255), "Cafeteria Turn": (670, 255),
    "School Turn": (750, 255), "Tower Turn": (880, 255),
}

# --- GRAPH EDGES: [from, to, metres].
# None = not measured yet, so the distance is estimated from the map points.
# Replace None with a real number after measuring that walkway.
METRES_PER_UNIT = 0.25
WALKWAYS = [
    ["Main Gate", "Entrance", None],
    ["Entrance", "Admin Office", None],
    ["Entrance", "Main Crossing", None],
    ["Main Crossing", "Side Gate Path", None],
    ["Side Gate Path", "GRC", None],
    ["Side Gate Path", "Side Gate", None],
    ["Side Gate", "Ground + Parking", None],
    ["Main Crossing", "Front Corridor", None],
    ["Front Corridor", "Talpur House", None],
    ["Front Corridor", "Ground Gate", None],
    ["Ground Gate", "Ground + Parking", None],
    ["Front Corridor", "West Lane", None],
    ["West Lane", "Sitting Area", None],
    ["West Lane", "Masjid 2 Corner", None],
    ["Masjid 2 Corner", "Masjid 2", None],
    ["Masjid 2 Corner", "Masjid Passage", None],
    ["Masjid Passage", "Masjid 1 Corner", None],
    ["Masjid 1 Corner", "Masjid 1", None],
    ["Masjid Passage", "Main Building Corner", None],
    ["Main Building Corner", "Main Building", None],
    ["Sitting Area", "Garden Walk", None],
    ["Garden Walk", "Main Building Corner", None],
    ["Garden Walk", "Library Turn", None],
    ["Library Turn", "Library One", None],
    ["Library Turn", "Garden", None],
    ["Main Crossing", "Cafeteria Turn", None],
    ["Cafeteria Turn", "Cafeteria", None],
    ["Cafeteria Turn", "School Turn", None],
    ["School Turn", "Abandoned Building", None],
    ["School Turn", "SMIU School", None],
    ["School Turn", "Tower Turn", None],
    ["Tower Turn", "IT Tower", None],
    ["Tower Turn", "Youth Development Center", None],
    ["Tower Turn", "SMIU Model School", None],
]

# --- FLOORS of the IT Tower, index = floor number. Neighbouring floors are
# joined by a stairs edge, so Dijkstra handles stairs exactly like walkways.
TOWER_FLOORS = ["IT Tower", "IT Library", "Labs 201-204", "Classes 301-304",
                "Classes 401-404", "Classes 501-504", "FYP & Conference Rooms"]
STAIRS_METRES = 8          # estimated walking length of one floor of stairs
WALK_METRES_PER_MIN = 75   # normal walking speed
STAIRS_SECONDS = 18        # time for one floor


def build_edges():
    """Every edge with its final weight: [from, to, metres, kind]."""
    edges = []
    for a, b, metres in WALKWAYS:
        if metres is None:
            metres = max(1, round(math.dist(NODES[a], NODES[b]) * METRES_PER_UNIT))
        edges.append([a, b, metres, "walk"])
    for i in range(len(TOWER_FLOORS) - 1):
        edges.append([TOWER_FLOORS[i], TOWER_FLOORS[i + 1], STAIRS_METRES, "stairs"])
    return edges


EDGES = build_edges()

# Rooms that can be booked: [code, place on the map, where it is].
# Sorted by room code - required for binary search.
ROOMS = [
    ["CLASS-301", "Classes 301-304", "IT Tower, 3rd floor"],
    ["CLASS-302", "Classes 301-304", "IT Tower, 3rd floor"],
    ["CLASS-303", "Classes 301-304", "IT Tower, 3rd floor"],
    ["CLASS-304", "Classes 301-304", "IT Tower, 3rd floor"],
    ["CLASS-401", "Classes 401-404", "IT Tower, 4th floor"],
    ["CLASS-402", "Classes 401-404", "IT Tower, 4th floor"],
    ["CLASS-403", "Classes 401-404", "IT Tower, 4th floor"],
    ["CLASS-404", "Classes 401-404", "IT Tower, 4th floor"],
    ["CLASS-501", "Classes 501-504", "IT Tower, 5th floor"],
    ["CLASS-502", "Classes 501-504", "IT Tower, 5th floor"],
    ["CLASS-503", "Classes 501-504", "IT Tower, 5th floor"],
    ["CLASS-504", "Classes 501-504", "IT Tower, 5th floor"],
    ["LAB-201", "Labs 201-204", "IT Tower, 2nd floor"],
    ["LAB-202", "Labs 201-204", "IT Tower, 2nd floor"],
    ["LAB-203", "Labs 201-204", "IT Tower, 2nd floor"],
    ["LAB-204", "Labs 201-204", "IT Tower, 2nd floor"],
]


def directions(legs):
    """Turn graph edges into short walking directions, joining straight parts."""
    steps = []
    heading = None
    for leg in legs:
        last = steps[-1] if steps else None
        if leg["climb"]:
            if last and last["kind"] == "stairs":
                last["floors"] += abs(leg["climb"])
                last["metres"] += leg["metres"]
                last["to"] = leg["to"]
            else:
                steps.append({"kind": "stairs", "turn": "up" if leg["climb"] > 0 else "down",
                              "floors": 1, "metres": leg["metres"], "to": leg["to"]})
            heading = None
            continue
        (x1, y1), (x2, y2) = NODES[leg["from"]], NODES[leg["to"]]
        new = math.atan2(y2 - y1, x2 - x1)
        if heading is None:
            turn = "start"
        else:
            angle = math.degrees(new - heading)
            angle = (angle + 180) % 360 - 180      # keep between -180 and 180
            turn = "straight" if abs(angle) < 25 else "right" if angle > 0 else "left"
        heading = new
        if turn == "straight":
            last["metres"] += leg["metres"]
            last["to"] = leg["to"]
        else:
            steps.append({"kind": "walk", "turn": turn, "metres": leg["metres"], "to": leg["to"],
                          "at": leg["from"]})
    return steps


class Campus:
    """Holds the same global state main.py has, plus the campus graph."""

    def __init__(self):
        self.places = [p[:] for p in PLACES]
        self.rooms = [r[:] for r in ROOMS]
        self.graph = Graph()
        for a, b, metres, _ in EDGES:
            self.graph.add_edge(a, b, metres)
        self.current = "Main Gate"
        self.back_stack = Stack()
        self.recent = LinkedList()
        self.booking_queue = Queue()
        self.approved = []
        self.trip = []            # every walk so far: last place -> next place

    # ---- snapshot of every structure, so the site can draw it -------------
    def state(self):
        return {
            "current": self.current,
            "current_info": next(p[1] for p in self.places if p[0] == self.current),
            "places": self.places,
            "rooms": self.rooms,
            "back_stack": list(self.back_stack.items),   # bottom -> top
            "recent": self.recent.to_list(),              # head -> tail
            "recent_size": self.recent.size,
            "queue": self.booking_queue.to_list(),        # front -> rear
            "queue_size": self.booking_queue.size,
            "approved": self.approved,
            "trip": self.trip,
            "trip_metres": sum(leg["metres"] for leg in self.trip),
            "nodes": NODES,
            "edges": EDGES,
            "floors": TOWER_FLOORS,
            "distances": dijkstra(self.graph, self.current)[0],   # from here to everywhere
        }

    # ---- shortest route between two places  (GRAPH + DIJKSTRA) -----------
    def shortest_route(self, start, goal):
        dist, prev, order = dijkstra(self.graph, start, goal)
        path = build_path(prev, goal)
        legs, up, down, stairs = [], 0, 0, 0
        for a, b in zip(path, path[1:]):
            metres = dist[b] - dist[a]
            climb = 0
            if a in TOWER_FLOORS and b in TOWER_FLOORS:
                climb = TOWER_FLOORS.index(b) - TOWER_FLOORS.index(a)
                stairs += metres
                up += max(climb, 0)
                down += max(-climb, 0)
            legs.append({"from": a, "to": b, "metres": metres, "climb": climb})
        seconds = (dist[goal] - stairs) / WALK_METRES_PER_MIN * 60 + (up + down) * STAIRS_SECONDS
        return {
            "from": start, "to": goal, "path": path, "legs": legs,
            "metres": dist[goal], "stairs_metres": stairs, "up": up, "down": down,
            "seconds": round(seconds),
            "steps": directions(legs),
            "trace": [{"node": n, "metres": dist[n], "prev": prev[n]} for n in order],
            "total_nodes": len(self.graph.adj),
        }

    def record_walk(self, route):
        """Add one leg (last place -> current place) to the trip."""
        self.trip.append({k: route[k] for k in ("from", "to", "metres", "up", "down", "seconds")})
        total = sum(leg["metres"] for leg in self.trip)
        return f"trip.append({route['from']!r} -> {route['to']!r}, {route['metres']} m)  ->  total {total} m"

    def find_route(self, from_n, to_n):
        start, goal = self.choose_place(from_n), self.choose_place(to_n)
        if start is None or goal is None:
            return {"ok": False, "message": "invalid place", "ops": []}
        if start[0] == goal[0]:
            return {"ok": False, "message": "start and destination are the same place", "ops": []}
        route = self.shortest_route(start[0], goal[0])
        return {"ok": True, "route": route,
                "message": f"shortest route {start[0]} -> {goal[0]}: {route['metres']} m",
                "ops": [f"dijkstra(graph, {start[0]!r}, {goal[0]!r})  ->  {route['metres']} m, "
                        f"settled {len(route['trace'])} of {route['total_nodes']} nodes",
                        f"build_path(prev, {goal[0]!r})  ->  {route['path']!r}"]}

    # ---- 1 show all places -------------------------------------------------
    # (the website always shows the list; data comes from state())

    # ---- 2 search a place  (LINEAR SEARCH) -------------------------------
    def search_place(self, word):
        word = word.strip().lower()
        checked = []

        def test(p):
            checked.append(p[0])
            return word in p[0].lower()

        result = linear_search(self.places, test)
        return {
            "ok": bool(result),
            "message": "no place found" if not result else f"{len(result)} place(s) found",
            "results": [self.places[i] for i in result],
            "trace": {"checked": len(checked), "matches": result},
            "ops": [f"linear_search(places, lambda p: {word!r} in p[0].lower())  ->  {result}"],
        }

    # ---- 3 find a room by code  (BINARY SEARCH) --------------------------
    def find_room(self, code):
        code = code.strip().upper()
        probes = []

        def key(r):
            probes.append(self.rooms.index(r))   # remember which index was "mid"
            return r[0]

        i = binary_search(self.rooms, code, key)

        # Re-play the probes to show low / mid / high at each step.
        steps, low, high = [], 0, len(self.rooms) - 1
        for mid in probes:
            value = self.rooms[mid][0]
            if value == code:
                decision = "found"
            elif value < code:
                decision = "go right"
            else:
                decision = "go left"
            steps.append({"low": low, "mid": mid, "high": high, "value": value, "decision": decision})
            if value < code:
                low = mid + 1
            elif value > code:
                high = mid - 1

        if i == -1:
            msg, room = "room not found", None
        else:
            room = self.rooms[i]
            msg = f"{room[0]} is in {room[2]}"
        return {
            "ok": i != -1,
            "message": msg,
            "room": room,
            "trace": {"target": code, "steps": steps, "index": i},
            "ops": [f"binary_search(rooms, {code!r}, key=lambda r: r[0])  ->  {i}"],
        }

    # ---- 4 go to a place  (STACK push + LINKED LIST update) --------------
    def choose_place(self, n):
        try:
            n = int(n)
        except (ValueError, TypeError):
            return None
        if n < 1 or n > len(self.places):
            return None
        return self.places[n - 1]

    def go_to(self, n):
        place = self.choose_place(n)
        if place is None:
            return {"ok": False, "message": "invalid place", "ops": []}
        if place[0] == self.current:
            return {"ok": False, "message": "you are already here", "ops": []}
        ops = []
        route = self.shortest_route(self.current, place[0])
        ops.append(f"dijkstra(graph, {self.current!r}, {place[0]!r})  ->  {route['metres']} m")
        self.back_stack.push(self.current)
        ops.append(f"back_stack.push({self.current!r})")
        self.current = place[0]
        removed = self.recent.remove(self.current)
        ops.append(f"recent.remove({self.current!r})  ->  {removed}")
        self.recent.add_front(self.current)
        ops.append(f"recent.add_front({self.current!r})")
        if self.recent.size > 5:
            self.recent.remove_last()
            ops.append("recent.remove_last()   # list was longer than 5")
        ops.append(self.record_walk(route))
        return {"ok": True, "message": f"you are at {self.current}", "detail": place[1],
                "route": route, "ops": ops}

    # ---- 5 go back  (STACK pop) ------------------------------------------
    def go_back(self):
        if self.back_stack.is_empty():
            return {"ok": False, "message": "nowhere to go back to", "ops": ["back_stack.is_empty()  ->  True"]}
        left = self.current
        self.current = self.back_stack.pop()
        route = self.shortest_route(left, self.current)
        return {"ok": True, "message": f"you are back at {self.current}", "route": route,
                "ops": [f"back_stack.pop()  ->  {self.current!r}", self.record_walk(route)]}

    # ---- 6 recently visited  (LINKED LIST traversal) ---------------------
    # (shown from state()["recent"], which is recent.to_list())

    # ---- 7 book a room  (QUEUE enqueue) ----------------------------------
    def book_room(self, code, name, hour):
        code = str(code).strip().upper()
        if binary_search(self.rooms, code, lambda r: r[0]) == -1:
            return {"ok": False, "message": "room not found", "ops": []}
        name = str(name).strip()
        try:
            hour = int(hour)
        except (ValueError, TypeError):
            return {"ok": False, "message": "invalid hour", "ops": []}
        if hour < 8 or hour > 17:
            return {"ok": False, "message": "invalid hour", "ops": []}
        self.booking_queue.enqueue([name, code, hour])
        return {"ok": True,
                "message": f"request added, your position is {self.booking_queue.size}",
                "ops": [f"booking_queue.enqueue({[name, code, hour]!r})"]}

    # ---- 8 pending requests  (QUEUE traversal) ---------------------------
    # (shown from state()["queue"], which is booking_queue.to_list())

    # ---- 9 process requests  (QUEUE dequeue + LINEAR SEARCH) -------------
    def process_bookings(self):
        if self.booking_queue.is_empty():
            return {"ok": False, "message": "no pending requests", "log": [], "ops": []}
        log, ops = [], []
        while not self.booking_queue.is_empty():
            name, code, hour = self.booking_queue.dequeue()
            ops.append(f"booking_queue.dequeue()  ->  {[name, code, hour]!r}")
            taken = linear_search(self.approved, lambda b: b[1] == code and b[2] == hour)
            ops.append(f"linear_search(approved, same room & hour)  ->  {taken}")
            if taken:
                by = self.approved[taken[0]][0]
                log.append({"name": name, "code": code, "hour": hour, "status": "rejected",
                            "text": f"{name} {code} {hour} -> rejected, already booked by {by}"})
            else:
                self.approved.append([name, code, hour])
                ops.append(f"approved.append({[name, code, hour]!r})")
                log.append({"name": name, "code": code, "hour": hour, "status": "approved",
                            "text": f"{name} {code} {hour} -> approved"})
        return {"ok": True, "message": f"processed {len(log)} request(s)", "log": log, "ops": ops}


# ---------------------------------------------------------------------------
# One entry point used by BOTH the local server and the browser (Pyodide)
# ---------------------------------------------------------------------------
def handle(campus, action, data):
    """Run one website action, e.g. handle(campus, "go_to", {"n": 3})."""
    if action == "state":
        return campus.state()
    routes = {
        "search_place": lambda: campus.search_place(str(data.get("word", ""))),
        "find_room": lambda: campus.find_room(str(data.get("code", ""))),
        "find_route": lambda: campus.find_route(data.get("from"), data.get("to")),
        "go_to": lambda: campus.go_to(data.get("n")),
        "go_back": lambda: campus.go_back(),
        "book_room": lambda: campus.book_room(data.get("code", ""), data.get("name", ""), data.get("hour")),
        "process_bookings": lambda: campus.process_bookings(),
    }
    if action == "reset":
        campus.__init__()
        result = {"ok": True, "message": "demo reset", "ops": []}
    elif action in routes:
        result = routes[action]()
    else:
        return None
    result["state"] = campus.state()
    return result
