"""
ASGI config for ludo_project.

Routes plain HTTP to Django and /ws/ traffic to the Channels
WebSocket consumers that power online multiplayer.
"""
import os

from channels.auth import AuthMiddlewareStack
from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "ludo_project.settings")

django_asgi_app = get_asgi_application()

import game.routing  # noqa: E402  (must come after django setup)

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": AuthMiddlewareStack(
            URLRouter(game.routing.websocket_urlpatterns)
        ),
    }
)
