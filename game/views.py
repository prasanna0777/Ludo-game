import json
import uuid

from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import MatchHistory, Room, RoomPlayer, SavedGame


def home(request):
    """Main menu: choose game mode."""
    return render(request, "index.html")


def local_game(request, mode):
    """Local hotseat / vs-AI board. `mode` is one of 2p, 3p, 4p, ai."""
    if mode not in ("2p", "3p", "4p", "ai"):
        return redirect("home")
    return render(request, "game.html", {"mode": mode, "online": False})


@require_http_methods(["POST"])
def create_room(request):
    max_players = int(request.POST.get("max_players", 4))
    display_name = request.POST.get("display_name", "Player 1")[:40]
    room = Room.objects.create(max_players=max_players)
    session_key = str(uuid.uuid4())
    RoomPlayer.objects.create(
        room=room,
        session_key=session_key,
        display_name=display_name,
        color="red",
    )
    request.session["ludo_session_key"] = session_key
    return redirect("online_room", code=room.code)


@require_http_methods(["POST"])
def join_room(request):
    code = request.POST.get("code", "").strip().upper()
    display_name = request.POST.get("display_name", "Player")[:40]
    room = get_object_or_404(Room, code=code)

    if room.is_full():
        return render(request, "index.html", {"error": "That room is already full."})

    taken_colors = set(room.players.values_list("color", flat=True))
    available = [c for c, _ in RoomPlayer.COLOR_CHOICES if c not in taken_colors][
        : room.max_players
    ]
    if not available:
        return render(request, "index.html", {"error": "That room is already full."})

    session_key = str(uuid.uuid4())
    RoomPlayer.objects.create(
        room=room,
        session_key=session_key,
        display_name=display_name,
        color=available[0],
    )
    request.session["ludo_session_key"] = session_key
    return redirect("online_room", code=room.code)


def online_room(request, code):
    room = get_object_or_404(Room, code=code)
    session_key = request.session.get("ludo_session_key", "")
    me = room.players.filter(session_key=session_key).first()
    if me is None:
        return redirect("home")
    return render(
        request,
        "game.html",
        {
            "mode": "online",
            "online": True,
            "room_code": room.code,
            "my_color": me.color,
            "session_key": session_key,
        },
    )


@csrf_exempt
@require_http_methods(["POST"])
def save_game(request):
    payload = json.loads(request.body or "{}")
    save = SavedGame.objects.create(
        label=payload.get("label", "Saved Game"),
        mode=payload.get("mode", "local"),
        state_json=payload.get("state", {}),
    )
    return JsonResponse({"save_id": str(save.save_id)})


def load_game(request, save_id):
    save = get_object_or_404(SavedGame, save_id=save_id)
    return JsonResponse(
        {
            "label": save.label,
            "mode": save.mode,
            "state": save.state_json,
        }
    )


def list_saves(request):
    saves = SavedGame.objects.order_by("-updated_at")[:20]
    return JsonResponse(
        {
            "saves": [
                {
                    "save_id": str(s.save_id),
                    "label": s.label,
                    "mode": s.mode,
                    "updated_at": s.updated_at.isoformat(),
                }
                for s in saves
            ]
        }
    )


@csrf_exempt
@require_http_methods(["POST"])
def record_match(request):
    payload = json.loads(request.body or "{}")
    MatchHistory.objects.create(
        mode=payload.get("mode", "local"),
        winner_color=payload.get("winner_color", ""),
        players_json=payload.get("players", []),
        moves_json=payload.get("moves", []),
    )
    return JsonResponse({"ok": True})


def stats(request):
    matches = MatchHistory.objects.order_by("-played_at")[:50]
    wins = {}
    for m in matches:
        wins[m.winner_color] = wins.get(m.winner_color, 0) + 1
    return JsonResponse(
        {
            "total_matches": matches.count(),
            "wins_by_color": wins,
            "recent": [
                {
                    "played_at": m.played_at.isoformat(),
                    "winner_color": m.winner_color,
                    "mode": m.mode,
                }
                for m in matches
            ],
        }
    )
