"""
WebSocket consumer for online Ludo rooms.

The consumer is intentionally a thin relay: the JavaScript rules
engine (static/js/engine.js) is authoritative for game logic on the
client that owns the current turn, and every accepted action is
broadcast to the rest of the room plus persisted as a state snapshot
so a disconnecting/reconnecting player can resume exactly where the
match left off.

Message protocol (JSON over the socket), all messages have a "type":

  client -> server:
    "join"            {display_name}
    "chat"             {text}
    "roll"             {value}                 (server relays + persists)
    "move"             {token_id, from, to}    (server relays + persists)
    "state_sync"       {state}                 (full engine state snapshot)
    "leave"            {}

  server -> clients:
    "player_joined"    {color, display_name}
    "player_left"      {color}
    "chat"             {color, display_name, text}
    "roll"             {color, value}
    "move"             {color, token_id, from, to}
    "state_sync"       {state}
    "room_full"        {}
    "error"            {message}
"""
import json

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from .models import Room, RoomPlayer


class RoomConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.code = self.scope["url_route"]["kwargs"]["code"].upper()
        self.group_name = f"room_{self.code}"
        self.color = None

        room = await self._get_room()
        if room is None:
            await self.close()
            return

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)
            if self.color:
                await self._set_connected(self.color, False)
                await self.channel_layer.group_send(
                    self.group_name,
                    {"type": "broadcast", "payload": {"type": "player_left", "color": self.color}},
                )

    async def receive(self, text_data):
        try:
            data = json.loads(text_data)
        except (TypeError, json.JSONDecodeError):
            return

        msg_type = data.get("type")

        if msg_type == "join":
            await self._handle_join(data)
        elif msg_type == "chat":
            await self._broadcast_as_me("chat", {"text": data.get("text", "")[:280]})
        elif msg_type == "roll":
            await self._broadcast_as_me("roll", {"value": data.get("value")})
        elif msg_type == "move":
            await self._broadcast_as_me(
                "move",
                {
                    "token_id": data.get("token_id"),
                    "from": data.get("from"),
                    "to": data.get("to"),
                },
            )
        elif msg_type == "state_sync":
            await self._save_state(data.get("state", {}))
            await self.channel_layer.group_send(
                self.group_name,
                {"type": "broadcast", "payload": {"type": "state_sync", "state": data.get("state", {})}},
            )
        elif msg_type == "leave":
            await self.close()

    async def broadcast(self, event):
        await self.send(text_data=json.dumps(event["payload"]))

    # -- helpers -----------------------------------------------------

    async def _handle_join(self, data):
        color = data.get("color")
        display_name = data.get("display_name", "Player")
        self.color = color
        await self._set_connected(color, True)
        room = await self._get_room()
        state = room.state_json if room else {}
        await self.send(text_data=json.dumps({"type": "state_sync", "state": state}))
        await self.channel_layer.group_send(
            self.group_name,
            {
                "type": "broadcast",
                "payload": {"type": "player_joined", "color": color, "display_name": display_name},
            },
        )

    async def _broadcast_as_me(self, msg_type, extra):
        payload = {"type": msg_type, "color": self.color}
        payload.update(extra)
        await self.channel_layer.group_send(
            self.group_name, {"type": "broadcast", "payload": payload}
        )

    @sync_to_async
    def _get_room(self):
        return Room.objects.filter(code=self.code).first()

    @sync_to_async
    def _set_connected(self, color, connected):
        RoomPlayer.objects.filter(room__code=self.code, color=color).update(
            is_connected=connected
        )

    @sync_to_async
    def _save_state(self, state):
        Room.objects.filter(code=self.code).update(state_json=state)
