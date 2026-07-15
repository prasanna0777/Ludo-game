from django.contrib import admin

from .models import MatchHistory, Room, RoomPlayer, SavedGame


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ("code", "max_players", "is_started", "is_finished", "created_at")
    search_fields = ("code",)


@admin.register(RoomPlayer)
class RoomPlayerAdmin(admin.ModelAdmin):
    list_display = ("room", "color", "display_name", "is_ai", "is_connected")


@admin.register(SavedGame)
class SavedGameAdmin(admin.ModelAdmin):
    list_display = ("label", "mode", "created_at", "updated_at")


@admin.register(MatchHistory)
class MatchHistoryAdmin(admin.ModelAdmin):
    list_display = ("played_at", "mode", "winner_color")
