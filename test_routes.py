"""Checks for the campus graph.  Run:  python test_routes.py"""

import random
import unittest

from campus import Campus, PLACES, ROOMS, NODES, EDGES, TOWER_FLOORS, STAIRS_METRES, handle
from structures import MinHeap

ALL = [p[0] for p in PLACES]


class RouteTests(unittest.TestCase):
    def setUp(self):
        self.campus = Campus()

    def test_heap_pops_in_sorted_order(self):
        rng = random.Random(1)
        values = [rng.randint(0, 50) for _ in range(300)]
        heap = MinHeap()
        for v in values:
            heap.push(v, None)
        self.assertEqual([heap.pop()[0] for _ in values], sorted(values))
        self.assertIsNone(heap.pop())

    def test_every_pair_matches_floyd_warshall(self):
        """An independent algorithm must agree on every shortest distance."""
        names = list(self.campus.graph.adj)
        best = {a: {b: 0 if a == b else float("inf") for b in names} for a in names}
        for a, b, m, _ in EDGES:
            best[a][b] = best[b][a] = min(best[a][b], m)
        for k in names:
            for a in names:
                for b in names:
                    best[a][b] = min(best[a][b], best[a][k] + best[k][b])
        weight = {frozenset(e[:2]): e[2] for e in EDGES}
        for a in ALL:
            for b in ALL:
                route = self.campus.shortest_route(a, b)
                self.assertEqual(route["metres"], best[a][b], (a, b))
                total = sum(weight[frozenset(pair)] for pair in zip(route["path"], route["path"][1:]))
                self.assertEqual(total, route["metres"])
                self.assertEqual(sum(s["metres"] for s in route["steps"]), route["metres"])

    def test_every_node_is_known(self):
        for name in self.campus.graph.adj:
            self.assertTrue(name in NODES or name in TOWER_FLOORS, name)
        for name in ALL:
            self.assertIn(name, self.campus.graph.adj)

    def test_floors(self):
        r = self.campus.shortest_route("Main Gate", "Classes 501-504")
        self.assertEqual((r["up"], r["down"], r["stairs_metres"]), (5, 0, 5 * STAIRS_METRES))
        r = self.campus.shortest_route("FYP & Conference Rooms", "Labs 201-204")
        self.assertEqual((r["up"], r["down"]), (0, 4))
        self.assertEqual(self.campus.shortest_route("Garden", "GRC")["up"], 0)

    def test_turns(self):
        turns = [s["turn"] for s in self.campus.shortest_route("Main Gate", "IT Library")["steps"]]
        self.assertEqual(turns, ["start", "right", "left", "up"])

    def test_rooms(self):
        codes = [r[0] for r in ROOMS]
        self.assertEqual(codes, sorted(codes))          # binary search needs this
        for code, place, where in ROOMS:
            self.assertIn([place, where], PLACES)
            found = handle(self.campus, "find_room", {"code": code.lower()})
            self.assertEqual(found["room"][0], code)
        self.assertEqual(len(self.campus.find_room("LAB-203")["trace"]["steps"]), 4)
        self.assertFalse(self.campus.find_room("CS-LAB")["ok"])

    def test_trip_measures_from_last_place(self):
        for n in (12, 19, 9):                    # Cafeteria, Labs 201-204, Library One
            state = handle(self.campus, "go_to", {"n": n})["state"]
        state = handle(self.campus, "go_back", {})["state"]
        stops = ["Main Gate", "Cafeteria", "Labs 201-204", "Library One", "Labs 201-204"]
        self.assertEqual([(t["from"], t["to"]) for t in state["trip"]], list(zip(stops, stops[1:])))
        expected = [self.campus.shortest_route(a, b)["metres"] for a, b in zip(stops, stops[1:])]
        self.assertEqual([t["metres"] for t in state["trip"]], expected)
        self.assertEqual(state["trip_metres"], sum(expected))
        handle(self.campus, "go_to", {"n": 19})  # already here: nothing is added
        self.assertEqual(len(self.campus.trip), 4)
        self.assertEqual(handle(self.campus, "reset", {})["state"]["trip"], [])

    def test_bad_input(self):
        for a, b in [(1, 1), (0, 2), (1, 99), (None, 2), ("x", 2)]:
            self.assertFalse(handle(self.campus, "find_route", {"from": a, "to": b})["ok"])

    def test_go_and_back_still_use_stack_and_list(self):
        handle(self.campus, "go_to", {"n": 17})
        s = handle(self.campus, "go_to", {"n": 12})["state"]
        self.assertEqual(s["back_stack"], ["Main Gate", "IT Tower"])
        self.assertEqual(s["recent"], ["Cafeteria", "IT Tower"])
        r = handle(self.campus, "go_back", {})
        self.assertEqual(r["state"]["current"], "IT Tower")


if __name__ == "__main__":
    unittest.main()
