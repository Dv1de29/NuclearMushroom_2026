import asyncio
import time

from channels.generic.websocket import AsyncJsonWebsocketConsumer

from . import realtime

# Closed with this when the token is missing, invalid or expired: refresh and reconnect.
CLOSE_UNAUTHORIZED = 4401


class NotificationConsumer(AsyncJsonWebsocketConsumer):
    """
    `ws/notifications/`: the signed-in user's notifications, live, while the app is open.
    Server to phone only. Each message is
    `{"type": "notification", "notification": {...}}`, shaped like `GET /notifications/`.

    The socket lasts as long as the access token that opened it, then closes with 4401.
    """

    async def connect(self):
        user = self.scope.get('user')
        # Accept, then close with a code, so the app can tell "sign in again" from a
        # network error (a refused handshake carries no code).
        await self.accept()
        if user is None:
            await self.close(code=CLOSE_UNAUTHORIZED)
            return

        self.group_name = realtime.group_for(user.id)
        await self.channel_layer.group_add(self.group_name, self.channel_name)

        delay = max(0.0, self.scope['token_expires_at'] - time.time())
        self.expiry = asyncio.get_running_loop().call_later(
            delay, lambda: asyncio.ensure_future(self.close(code=CLOSE_UNAUTHORIZED))
        )

    async def disconnect(self, code):
        if getattr(self, 'expiry', None):
            self.expiry.cancel()
        if getattr(self, 'group_name', None):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive_json(self, content, **kwargs):
        """The phone doesn't send anything; ignore it."""

    async def notification_created(self, event):
        await self.send_json({'type': 'notification', 'notification': event['notification']})
