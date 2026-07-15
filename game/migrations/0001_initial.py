import uuid

import game.models
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="Room",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("code", models.CharField(default=game.models.generate_room_code, max_length=8, unique=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("max_players", models.PositiveSmallIntegerField(default=4)),
                ("is_started", models.BooleanField(default=False)),
                ("is_finished", models.BooleanField(default=False)),
                ("state_json", models.JSONField(blank=True, default=dict)),
            ],
        ),
        migrations.CreateModel(
            name="SavedGame",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("save_id", models.UUIDField(default=uuid.uuid4, editable=False, unique=True)),
                ("label", models.CharField(default="Saved Game", max_length=80)),
                ("mode", models.CharField(default="local", max_length=20)),
                ("state_json", models.JSONField(default=dict)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
        ),
        migrations.CreateModel(
            name="MatchHistory",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("save_id", models.UUIDField(default=uuid.uuid4, editable=False, unique=True)),
                ("mode", models.CharField(default="local", max_length=20)),
                ("winner_color", models.CharField(blank=True, max_length=10)),
                ("players_json", models.JSONField(default=list)),
                ("moves_json", models.JSONField(default=list)),
                ("played_at", models.DateTimeField(auto_now_add=True)),
            ],
        ),
        migrations.CreateModel(
            name="RoomPlayer",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("session_key", models.CharField(default=uuid.uuid4, max_length=64)),
                ("display_name", models.CharField(default="Player", max_length=40)),
                (
                    "color",
                    models.CharField(
                        choices=[("red", "Red"), ("green", "Green"), ("yellow", "Yellow"), ("blue", "Blue")],
                        max_length=10,
                    ),
                ),
                ("is_ai", models.BooleanField(default=False)),
                ("is_connected", models.BooleanField(default=True)),
                ("joined_at", models.DateTimeField(auto_now_add=True)),
                (
                    "room",
                    models.ForeignKey(
                        on_delete=models.deletion.CASCADE, related_name="players", to="game.room"
                    ),
                ),
            ],
            options={
                "unique_together": {("room", "color")},
            },
        ),
    ]
