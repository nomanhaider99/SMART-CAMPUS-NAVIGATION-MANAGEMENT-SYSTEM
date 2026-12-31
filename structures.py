class Node:
    def __init__(self, data):
        self.data = data
        self.next = None


class LinkedList:
    def __init__(self):
        self.head = None
        self.size = 0

    def add_front(self, data):
        node = Node(data)
        node.next = self.head
        self.head = node
        self.size += 1

    def remove(self, data):
        prev = None
        cur = self.head
        while cur:
            if cur.data == data:
                if prev:
                    prev.next = cur.next
                else:
                    self.head = cur.next
                self.size -= 1
                return True
            prev = cur
            cur = cur.next
        return False

    def remove_last(self):
        if self.head is None:
            return
        if self.head.next is None:
            self.head = None
        else:
            cur = self.head
            while cur.next.next:
                cur = cur.next
            cur.next = None
        self.size -= 1

    def to_list(self):
        out = []
        cur = self.head
        while cur:
            out.append(cur.data)
            cur = cur.next
        return out


class Stack:
    def __init__(self):
        self.items = []

    def push(self, x):
        self.items.append(x)

    def pop(self):
        if not self.items:
            return None
        return self.items.pop()

    def is_empty(self):
        return len(self.items) == 0


class Queue:
    def __init__(self):
        self.front = None
        self.rear = None
        self.size = 0

    def enqueue(self, data):
        node = Node(data)
        if self.rear:
            self.rear.next = node
        else:
            self.front = node
        self.rear = node
        self.size += 1

    def dequeue(self):
        if self.front is None:
            return None
        node = self.front
        self.front = node.next
        if self.front is None:
            self.rear = None
        self.size -= 1
        return node.data

    def is_empty(self):
        return self.size == 0

    def to_list(self):
        out = []
        cur = self.front
        while cur:
            out.append(cur.data)
            cur = cur.next
        return out


def linear_search(items, test):
    found = []
    for i in range(len(items)):
        if test(items[i]):
            found.append(i)
    return found


def binary_search(items, target, key):
    low = 0
    high = len(items) - 1
    while low <= high:
        mid = (low + high) // 2
        value = key(items[mid])
        if value == target:
            return mid
        if value < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1


class MinHeap:
    """Binary heap stored in a list. The smallest priority is always at index 0."""

    def __init__(self):
        self.items = []

    def push(self, priority, data):
        self.items.append((priority, data))
        i = len(self.items) - 1
        while i > 0:
            parent = (i - 1) // 2
            if self.items[parent][0] <= self.items[i][0]:
                break
            self.items[parent], self.items[i] = self.items[i], self.items[parent]
            i = parent

    def pop(self):
        if not self.items:
            return None
        top = self.items[0]
        last = self.items.pop()
        if self.items:
            self.items[0] = last
            i = 0
            while True:
                small = i
                for child in (2 * i + 1, 2 * i + 2):
                    if child < len(self.items) and self.items[child][0] < self.items[small][0]:
                        small = child
                if small == i:
                    break
                self.items[small], self.items[i] = self.items[i], self.items[small]
                i = small
        return top

    def is_empty(self):
        return len(self.items) == 0


class Graph:
    """Weighted, undirected graph stored as an adjacency list."""

    def __init__(self):
        self.adj = {}

    def add_node(self, name):
        if name not in self.adj:
            self.adj[name] = []

    def add_edge(self, a, b, weight):
        self.add_node(a)
        self.add_node(b)
        self.adj[a].append((b, weight))
        self.adj[b].append((a, weight))

    def neighbours(self, name):
        return self.adj[name]


def dijkstra(graph, start, goal=None):
    """Shortest distances from start. Stops early once goal is settled.

    Returns (dist, prev, order):
      dist  - best known distance to each node reached
      prev  - the node we came from, used to rebuild the path
      order - nodes in the order their shortest distance became final
    """
    dist = {start: 0}
    prev = {start: None}
    order = []
    done = set()
    heap = MinHeap()
    heap.push(0, start)
    while not heap.is_empty():
        d, node = heap.pop()
        if node in done:
            continue
        done.add(node)
        order.append(node)
        if node == goal:
            break
        for other, weight in graph.neighbours(node):
            if other not in dist or d + weight < dist[other]:
                dist[other] = d + weight
                prev[other] = node
                heap.push(dist[other], other)
    return dist, prev, order


def build_path(prev, goal):
    """Walk back from goal to start through prev, then reverse."""
    if goal not in prev:
        return []
    path = []
    node = goal
    while node is not None:
        path.append(node)
        node = prev[node]
    path.reverse()
    return path
