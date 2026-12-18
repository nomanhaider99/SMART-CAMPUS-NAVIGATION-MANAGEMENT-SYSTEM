"""
SMART CAMPUS - business logic for the website
=============================================

Same data and same functions as main.py. The only difference: instead of
print()/input() they receive values and RETURN the result (as a dict), so a
website can show it.

The data structures are imported unchanged from structures.py.

This file is used in two places:
  * app.py      - local Python web server   (python app.py)
  * the browser - on Vercel, Python runs inside the page with Pyodide

Extra "trace"/"ops" info is collected only so the website can draw what
happened. It is gathered through the lambdas passed to the searches, so the
search code itself is untouched.
"""

from structures import LinkedList, Stack, Queue, linear_search, binary_search

# ---------------------------------------------------------------------------
# Same data as main.py
# ---------------------------------------------------------------------------
PLACES = [
    ["Main Gate", "Entry point of the campus"],
    ["Admin Block", "150 m straight from Main Gate"],
    ["Library", "Turn left after Admin Block, 100 m"],
    ["CS Department", "Behind Admin Block, 250 m"],
    ["Lab Block", "Next to CS Department, 80 m"],
    ["Cafeteria", "Opposite the Library, 120 m"],
    ["Hostel", "Behind the Cafeteria, 350 m"],
    ["Sports Ground", "Next to the Hostel, 150 m"],
    ["Auditorium", "Past Lab Block, 180 m"],
]

# Sorted by room code - required for binary search.
ROOMS = [
    ["ADM-MEET", "Admin Block", 15],
    ["AUD-1", "Auditorium", 300],
    ["CS-101", "CS Department", 60],
    ["CS-LAB", "Lab Block", 40],
    ["LIB-1", "Library", 20],
    ["SPT-HALL", "Sports Ground", 100],
]


class Campus:
    """Holds the same global state main.py has, plus the same functions."""

    def __init__(self):
        self.places = [p[:] for p in PLACES]
        self.rooms = [r[:] for r in ROOMS]
        self.current = "Main Gate"
        self.back_stack = Stack()
        self.recent = LinkedList()
        self.booking_queue = Queue()
        self.approved = []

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
        }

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
            msg = f"{room[0]} is in {room[1]} - capacity {room[2]}"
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
        return {"ok": True, "message": f"you are at {self.current}", "detail": place[1], "ops": ops}

    # ---- 5 go back  (STACK pop) ------------------------------------------
    def go_back(self):
        if self.back_stack.is_empty():
            return {"ok": False, "message": "nowhere to go back to", "ops": ["back_stack.is_empty()  ->  True"]}
        self.current = self.back_stack.pop()
        return {"ok": True, "message": f"you are back at {self.current}",
                "ops": [f"back_stack.pop()  ->  {self.current!r}"]}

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
