# Ludo Game

A full, playable Ludo (Parcheesi-style) board game built with Django +
Django Channels on the backend and vanilla HTML/CSS/JS on the
frontend. Supports local hotseat play (2–4 players), a vs-AI mode,
and online multiplayer rooms over WebSockets.

## Quick start

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

Then open **http://127.0.0.1:8000/** in your browser.

Because online multiplayer uses WebSockets (ASGI), `runserver` works
fine for development (Django autodetects Channels via
`ASGI_APPLICATION`). For production, run behind Daphne/Uvicorn:

```bash
daphne -b 0.0.0.0 -p 8000 ludo_project.asgi:application
```

## Project structure

```
ludo/
├── manage.py
├── requirements.txt
├── ludo_project/          # Django project (settings, urls, asgi/wsgi)
├── game/                  # The Ludo app
│   ├── models.py          #   Room / RoomPlayer / SavedGame / MatchHistory
│   ├── views.py           #   Menu, local game, room create/join, save/stats APIs
│   ├── urls.py
│   ├── consumers.py       #   Channels WebSocket consumer (online rooms)
│   ├── routing.py         #   ws:// URL routing
│   └── admin.py
├── templates/
│   ├── index.html         # Main menu
│   └── game.html          # Board screen (local + online)
└── static/
    ├── css/style.css      # All visual styling, animations, dark mode
    └── js/
        ├── engine.js      # Rules engine (board geometry, moves, captures, turns)
        ├── ai.js           # Priority-based AI opponent
        ├── board.js        # DOM renderer for the board + tokens
        ├── audio.js        # Web Audio–synthesized sound effects
        ├── network.js      # WebSocket client for online rooms
        ├── main.js         # Glue: turn flow, dice UI, win celebration
        └── settings.js     # Menu-screen settings modal
```

## Game modes

- **Vs AI** — pick your color, the rest are played by the built-in AI.
- **2 / 3 / 4 Players** — local hotseat, pick which colors are in play.
- **Online Multiplayer** — create a room (get a 6-character code) or
  join one. Moves, dice rolls, and chat are synchronized in real time
  over a WebSocket; a full state snapshot is stored server-side so a
  disconnecting player can rejoin the same room and resume.

## Rules implemented

- A token can only leave base on a roll of **6**.
- Rolling a **6** grants an extra roll; three **6**s in a row forfeits
  the turn entirely.
- Landing exactly on an opponent's single token **captures** it back
  to base — except on the 8 safe squares (each color's start square
  plus one star square per arm), which are always protected.
- Two or more of your own tokens sharing a square form a **block**:
  opposing tokens can neither land on nor pass through that square.
- Tokens must reach the center with an **exact** roll — an overshoot
  is not a legal move.
- First player to bring all 4 tokens home wins; the match result is
  recorded for the statistics screen.

## Notes on scope / implementation choices

- **Audio** is synthesized live with the Web Audio API (`audio.js`)
  rather than shipped as binary sample files, so the project has no
  external/licensed asset dependencies and never has a "missing
  sound" problem.
- **Avatars** are rendered as CSS-colored circles rather than bitmap
  images, for the same reason.
- **Online multiplayer** uses Django's in-memory channel layer, which
  is fine for a single-process dev/demo deployment. For a
  multi-process production deployment, install `channels_redis` and
  point `CHANNEL_LAYERS` at a Redis instance (see the commented-out
  block in `ludo_project/settings.py`).
- The rules engine (`engine.js`) is the single source of truth and is
  reused unmodified across local, AI, and online play — online play
  simply broadcasts each accepted action so every browser's copy of
  the engine stays in sync.
