"""
ASGI entry point: plain Django for HTTP, Channels for WebSockets.

WebSockets are authenticated by the JWT access token in the handshake's `Authorization`
header (`api.ws_auth.JWTAuthMiddleware`). There's no Origin check: the app sends no
Origin, and with no cookies involved a web page can't open a socket as someone else.
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

# Set Django up before importing anything that touches models.
django_asgi_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402

from api.routing import websocket_urlpatterns  # noqa: E402
from api.ws_auth import JWTAuthMiddleware  # noqa: E402

application = ProtocolTypeRouter(
    {
        'http': django_asgi_app,
        'websocket': JWTAuthMiddleware(URLRouter(websocket_urlpatterns)),
    }
)
