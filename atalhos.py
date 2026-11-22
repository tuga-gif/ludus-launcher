# -*- coding: utf-8 -*-
"""The keyboard shortcut map, in one place.

For a long time there were two. The keys that **do** something lived in
`_JS_SHORTCUTS` in `app.py` — a seven-letter `routes` that the "Shortcuts"
extension injects into all pages. The keys that are **shown** lived in
`js/controlos_page.js`, written again by hand for the 3D keyboard to draw.

Two lists with the same information always diverge; the only question is when.
There was a test to force them to agree, which solved the symptom: if they
diverged, someone was warned. But they continued to be two, and neither could
change at runtime — which worked while shortcuts were fixed, and stopped working
the day they could be changed in settings.

So the list moved here, and this file is now the only one that knows it.
`app.py` builds the `routes` from it, `/js/atalhos.js` serves it to the 3D
keyboard, and anyone who wants to add a shortcut changes one place.

About what's remappable: only what has `route` is. The others — Escape, Tab,
arrows — are not our shortcuts, they're the normal behavior of a web page,
and letting them be changed would be promising something we can't deliver.
They appear in the list anyway because whoever opens the controls screen wants
to know what the app does, not what the app allows configuring.
"""


# `code` is the value of `KeyboardEvent.key`, exactly as the rest of the code
# compares it. `route` only exists in those that change pages — and it's those,
# and only those, that can be changed.
SHORTCUTS = [
    {"code": "Escape", "symbol": "Esc",
     "description": "Closes what is open, or goes back",
     "where": "Everywhere in the app"},
    {"code": "Enter", "symbol": "Enter",
     "description": "Opens the focused item",
     "where": "Library, achievements and profile"},
    {"code": " ", "symbol": "Space",
     "description": "Opens the focused item",
     "where": "Library, achievements and profile"},
    {"code": "Tab", "symbol": "Tab",
     "description": "Moves the focus to the next element",
     "where": "Everywhere in the app"},
    {"code": "ArrowLeft", "symbol": "←",
     "description": "Previous image in the gallery, or previous profile",
     "where": "Game details and profile"},
    {"code": "ArrowRight", "symbol": "→",
     "description": "Next image in the gallery, or next profile",
     "where": "Game details and profile"},
    {"code": "F1", "symbol": "F1",
     "description": "Skips the current step",
     "where": "Profile setup only"},

    {"code": "b", "symbol": "B", "route": "/biblioteca",
     "description": "Go to the Library", "where": "Shortcuts extension"},
    {"code": "l", "symbol": "L", "route": "/catalogue",
     "description": "Go to the Store", "where": "Shortcuts extension"},
    {"code": "d", "symbol": "D", "route": "/downloads",
     "description": "Go to Downloads", "where": "Shortcuts extension"},
    {"code": "c", "symbol": "C", "route": "/conquistas",
     "description": "Go to Achievements", "where": "Shortcuts extension"},
    {"code": "r", "symbol": "R", "route": "/gamebase",
     "description": "Go to GameBase", "where": "Shortcuts extension"},
    {"code": "e", "symbol": "E", "route": "/extensoes",
     "description": "Go to Extensions", "where": "Shortcuts extension"},
    {"code": "s", "symbol": "S", "route": "/settings",
     "description": "Go to Settings", "where": "Shortcuts extension"},

    {"code": "k", "symbol": "Ctrl K", "ctrl": True,
     "description": "Opens the command palette",
     "where": "Command palette extension"},
]


def remappable():
    """Those that can be changed: the ones that go somewhere."""
    return [a for a in SHORTCUTS if a.get("route")]


def default_routes():
    """`{key: route}` — the form that the `routes` of `_JS_SHORTCUTS` has."""
    return {a["code"]: a["route"] for a in remappable()}


def already_used_keys():
    """Everything already occupied, for remapping to refuse conflicts.

    Non-remappable keys also enter: giving Escape to the Library doesn't break
    anything in our code, but breaks the expectation of whoever presses Escape
    to close a window.
    """
    return {a["code"] for a in SHORTCUTS if not a.get("ctrl")}
