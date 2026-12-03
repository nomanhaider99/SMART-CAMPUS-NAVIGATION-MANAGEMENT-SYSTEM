from structures import LinkedList, Stack, Queue, linear_search, binary_search

places = [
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

rooms = [
    ["ADM-MEET", "Admin Block", 15],
    ["AUD-1", "Auditorium", 300],
    ["CS-101", "CS Department", 60],
    ["CS-LAB", "Lab Block", 40],
    ["LIB-1", "Library", 20],
    ["SPT-HALL", "Sports Ground", 100],
]

current = "Main Gate"
back_stack = Stack()
recent = LinkedList()
booking_queue = Queue()
approved = []


def show_places():
    for i in range(len(places)):
        print(" ", i + 1, places[i][0])


def search_place():
    word = input("search word: ").strip().lower()
    result = linear_search(places, lambda p: word in p[0].lower())
    if not result:
        print("no place found")
    for i in result:
        print(" ", places[i][0], "-", places[i][1])


def find_room():
    code = input("room code: ").strip().upper()
    i = binary_search(rooms, code, lambda r: r[0])
    if i == -1:
        print("room not found")
    else:
        print(" ", rooms[i][0], "is in", rooms[i][1], "- capacity", rooms[i][2])


def choose_place():
    show_places()
    try:
        n = int(input("place number: "))
    except ValueError:
        return None
    if n < 1 or n > len(places):
        return None
    return places[n - 1]


def go_to():
    global current
    place = choose_place()
    if place is None:
        print("invalid place")
        return
    if place[0] == current:
        print("you are already here")
        return
    back_stack.push(current)
    current = place[0]
    recent.remove(current)
    recent.add_front(current)
    if recent.size > 5:
        recent.remove_last()
    print("you are at", current)
    print(place[1])


def go_back():
    global current
    if back_stack.is_empty():
        print("nowhere to go back to")
        return
    current = back_stack.pop()
    print("you are back at", current)


def show_recent():
    items = recent.to_list()
    if not items:
        print("nothing visited yet")
    for p in items:
        print(" ", p)


def book_room():
    code = input("room code: ").strip().upper()
    if binary_search(rooms, code, lambda r: r[0]) == -1:
        print("room not found")
        return
    name = input("your name: ").strip()
    try:
        hour = int(input("hour (8-17): "))
    except ValueError:
        print("invalid hour")
        return
    if hour < 8 or hour > 17:
        print("invalid hour")
        return
    booking_queue.enqueue([name, code, hour])
    print("request added, your position is", booking_queue.size)


def show_pending():
    items = booking_queue.to_list()
    if not items:
        print("no pending requests")
    for i in range(len(items)):
        print(" ", i + 1, items[i][0], items[i][1], items[i][2])


def process_bookings():
    if booking_queue.is_empty():
        print("no pending requests")
        return
    while not booking_queue.is_empty():
        name, code, hour = booking_queue.dequeue()
        taken = linear_search(approved, lambda b: b[1] == code and b[2] == hour)
        if taken:
            print(name, code, hour, "-> rejected, already booked by", approved[taken[0]][0])
        else:
            approved.append([name, code, hour])
            print(name, code, hour, "-> approved")


menu = """
1 show all places
2 search a place
3 find a room by code
4 go to a place
5 go back
6 recently visited
7 book a room
8 pending requests
9 process requests
0 exit"""


def main():
    actions = {
        1: show_places,
        2: search_place,
        3: find_room,
        4: go_to,
        5: go_back,
        6: show_recent,
        7: book_room,
        8: show_pending,
        9: process_bookings,
    }
    print("SMART CAMPUS")
    while True:
        print(menu)
        print("you are at:", current)
        try:
            choice = int(input("> "))
        except ValueError:
            print("invalid option")
            continue
        if choice == 0:
            break
        if choice in actions:
            actions[choice]()
        else:
            print("invalid option")


main()
