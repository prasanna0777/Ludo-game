"""
Persistence layer for online multiplayer rooms and save/resume support.

The authoritative rules engine itself lives in JavaScript
(static/js/engine.js) so a single implementation drives both the local
hotseat/AI modes and the state that gets synchronized between browsers
in an online room. The server just stores the latest serialized state
per room and relays events between connected clients.
"""
import random
import string
import uuid

from django.db import models


def generate_room_code():
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=6))


class Room(models.Model):
    """An online multiplayer lobby / in-progress match."""

    code = models.CharField(max_length=8, unique=True, default=generate_room_code)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    max_players = models.PositiveSmallIntegerField(default=4)
    is_started = models.BooleanField(default=False)
    is_finished = models.BooleanField(default=False)
    # Full JSON snapshot of the engine state (tokens, turn, dice, etc).
    state_json = models.JSONField(default=dict, blank=True)

    def __str__(self):
        return f"Room {self.code} ({self.get_player_count()} players)"

    def get_player_count(self):
        return self.players.count()

    def is_full(self):
        return self.get_player_count() >= self.max_players


class RoomPlayer(models.Model):
    """A seat inside a Room."""

    COLOR_CHOICES = [
        ("red", "Red"),
        ("green", "Green"),
        ("yellow", "Yellow"),
        ("blue", "Blue"),
    ]

    room = models.ForeignKey(Room, related_name="players", on_delete=models.CASCADE)
    session_key = models.CharField(max_length=64, default=uuid.uuid4)
    display_name = models.CharField(max_length=40, default="Player")
    color = models.CharField(max_length=10, choices=COLOR_CHOICES)
    is_ai = models.BooleanField(default=False)
    is_connected = models.BooleanField(default=True)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("room", "color")

    def __str__(self):
        return f"{self.display_name} ({self.color}) in {self.room.code}"


class SavedGame(models.Model):
    """A locally-saved offline game a player can resume later."""

    save_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    label = models.CharField(max_length=80, default="Saved Game")
    mode = models.CharField(max_length=20, default="local")
    state_json = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.label} ({self.created_at:%Y-%m-%d %H:%M})"


class MatchHistory(models.Model):
    """Completed-match record for statistics and replay."""

    save_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    mode = models.CharField(max_length=20, default="local")
    winner_color = models.CharField(max_length=10, blank=True)
    players_json = models.JSONField(default=list)
    moves_json = models.JSONField(default=list)
    played_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Match {self.played_at:%Y-%m-%d %H:%M} won by {self.winner_color}"
