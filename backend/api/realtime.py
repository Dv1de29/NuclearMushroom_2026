"""
Live notifications over WebSockets (see `consumers.NotificationConsumer`): each new
notification goes to its user's open sockets, after the transaction commits. Like
pushes, it holds no task content, only ids and who did what.
"""

import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction

logger = logging.getLogger(__name__)


def group_for(user_id: int) -> str:
    return f'user-{user_id}'


def broadcast(notifications) -> None:
    """Sends these notifications to their users' sockets once the transaction commits."""
    if not notifications:
        return
    from .serializers import NotificationSerializer

    messages = [(n.user_id, dict(NotificationSerializer(n).data)) for n in notifications]
    transaction.on_commit(lambda: _send(messages))


def _send(messages) -> None:
    layer = get_channel_layer()
    if layer is None:
        return
    for user_id, data in messages:
        try:
            async_to_sync(layer.group_send)(
                group_for(user_id), {'type': 'notification.created', 'notification': data}
            )
        except Exception:
            logger.exception('Live notification to user %s failed', user_id)
