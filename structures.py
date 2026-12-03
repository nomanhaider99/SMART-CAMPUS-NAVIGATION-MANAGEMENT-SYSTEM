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
