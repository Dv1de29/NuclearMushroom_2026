"""
WebSocket authentication: the JWT access token from the handshake's
`Authorization: Bearer <token>` header. Never from the query string, since URLs end up
in server and proxy logs.

Sets `scope['user']` to the user (or None) and `scope['token_expires_at']` (Unix time),
so the consumer can close the socket when the token runs out.
"""

from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import AccessToken

User = get_user_model()


def _bearer_token(scope) -> str | None:
    for name, value in scope.get('headers', []):
        if name == b'authorization':
            parts = value.decode('latin-1').split()
            if len(parts) == 2 and parts[0].lower() == 'bearer':
                return parts[1]
    return None


@database_sync_to_async
def _standard_user(user_id):
    """Same rule as `IsStandardUser`: an activated, standard account with E2EE keys."""
    return (
        User.objects.filter(
            pk=user_id,
            is_active=True,
            is_agent=False,
            must_change_password=False,
            role=User.Role.USER,
            public_key__isnull=False,
        )
        .exclude(public_key='')
        .first()
    )


class JWTAuthMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        scope = dict(scope, user=None, token_expires_at=None)
        token = _bearer_token(scope)
        if token:
            try:
                access = AccessToken(token)
            except TokenError:
                access = None
            if access is not None:
                scope['user'] = await _standard_user(access[api_settings.USER_ID_CLAIM])
                scope['token_expires_at'] = access['exp']
        return await self.app(scope, receive, send)
