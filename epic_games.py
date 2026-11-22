EPIC_BASE_ID = 90000000

EPIC_GAMES = [
    {"id": 90000001, "name": "Alan Wake 2", "genres": ["Action", "Horror", "Adventure"], "store": "epic", "cover": ""},
    {"id": 90000002, "name": "Kena: Bridge of Spirits", "genres": ["Adventure", "Action"], "store": "epic", "cover": ""},
    {"id": 90000003, "name": "Control", "genres": ["Action", "Adventure"], "store": "epic", "cover": ""},
    {"id": 90000004, "name": "Sifu", "genres": ["Action", "Beat 'em up"], "store": "epic", "cover": ""},
    {"id": 90000005, "name": "Hades II", "genres": ["Action", "Roguelike", "Indie"], "store": "epic", "cover": ""},
    {"id": 90000006, "name": "Alan Wake Remastered", "genres": ["Action", "Horror", "Adventure"], "store": "epic", "cover": ""},
    {"id": 90000007, "name": "Star Wars Jedi: Survivor", "genres": ["Action", "Adventure"], "store": "epic", "cover": ""},
    {"id": 90000008, "name": "Red Dead Redemption 2", "genres": ["Action", "Open World"], "store": "epic", "cover": ""},
    {"id": 90000009, "name": "Grand Theft Auto V", "genres": ["Action", "Open World"], "store": "epic", "cover": ""},
]

_EPIC_BY_ID = {g["id"]: g for g in EPIC_GAMES}


def is_epic_id(game_id):
    try:
        return int(game_id) in _EPIC_BY_ID
    except (TypeError, ValueError):
        return False


def get_epic_game(game_id):
    try:
        return _EPIC_BY_ID.get(int(game_id))
    except (TypeError, ValueError):
        return None
