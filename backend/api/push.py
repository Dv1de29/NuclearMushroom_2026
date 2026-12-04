"""
Push notifications through Firebase Cloud Messaging (FCM), so a phone hears about a
task even while the app is closed.

End-to-end encryption: the server never knows task titles, so a push only says who did
what ("bob completed a task") and carries the task id. Tapping it opens the task, which
the phone decrypts. Google sees the type, the actor's username and ids, nothing more.

Pushes go out after the database transaction commits (never for a change that rolled
back), on a background thread so FCM can't slow the request. Tokens FCM reports as
gone are deleted. Off unless `settings.FIREBASE_CREDENTIALS_FILE` exists.
"""

import logging
import threading
from pathlib import Path

from django.conf import settings
from django.db import connections, transaction

from .models import DeviceToken, Notification

logger = logging.getLogger(__name__)

# The app creates this Android notification channel (`expo-notifications`).
ANDROID_CHANNEL_ID = 'tasks'

_TEXT = {
    Notification.Type.ASSIGNED: ('New task', '{actor} gave you a task'),
    Notification.Type.REVIEW_REQUESTED: ('Review requested', '{actor} asked you to review a task'),
    Notification.Type.COMPLETED: ('Task completed', '{actor} completed a task'),
}


def is_enabled() -> bool:
    path = settings.FIREBASE_CREDENTIALS_FILE
    return bool(path) and Path(path).is_file()


def build_push(notification: Notification) -> dict:
    """What to send for one notification row (no task content, see above)."""
    title, body = _TEXT[notification.type]
    actor = notification.actor.username if notification.actor else 'Someone'
    return {
        'user_id': notification.user_id,
        'title': title,
        'body': body.format(actor=actor),
        # FCM data values must be strings.
        'data': {
            'type': notification.type,
            'task_id': str(notification.task_id),
            'notification_id': str(notification.pk or ''),
        },
    }


def schedule(notifications: list[Notification]) -> None:
    """Pushes these notifications once the current transaction commits."""
    if not notifications or not is_enabled():
        return
    pushes = [build_push(notification) for notification in notifications]
    transaction.on_commit(lambda: _start(pushes))


def _start(pushes: list[dict]) -> None:
    threading.Thread(target=_run, args=(pushes,), daemon=True, name='fcm-push').start()


def _run(pushes: list[dict]) -> None:
    try:
        deliver(pushes)
    finally:
        # This thread opened its own database connection.
        connections.close_all()


def deliver(pushes: list[dict]) -> None:
    """Sends each push to every phone of its user; forgets phones FCM says are gone."""
    for push in pushes:
        tokens = list(
            DeviceToken.objects.filter(user_id=push['user_id']).values_list('token', flat=True)
        )
        if not tokens:
            continue
        try:
            dead = _send(tokens, push)
        except Exception:
            logger.exception('Push to user %s failed', push['user_id'])
            continue
        if dead:
            DeviceToken.objects.filter(token__in=dead).delete()


_app = None
_app_lock = threading.Lock()


def _firebase_app():
    global _app
    with _app_lock:
        if _app is None:
            import firebase_admin
            from firebase_admin import credentials

            _app = firebase_admin.initialize_app(
                credentials.Certificate(settings.FIREBASE_CREDENTIALS_FILE), name='push'
            )
    return _app


def _send(tokens: list[str], push: dict) -> list[str]:
    """Sends one push to these tokens; returns the ones FCM says no longer exist."""
    from firebase_admin import messaging

    message = messaging.MulticastMessage(
        tokens=tokens,
        notification=messaging.Notification(title=push['title'], body=push['body']),
        data=push['data'],
        android=messaging.AndroidConfig(
            priority='high',
            notification=messaging.AndroidNotification(channel_id=ANDROID_CHANNEL_ID),
        ),
    )
    response = messaging.send_each_for_multicast(message, app=_firebase_app())
    dead = []
    for token, result in zip(tokens, response.responses):
        if result.success:
            continue
        if isinstance(result.exception, (messaging.UnregisteredError, messaging.SenderIdMismatchError)):
            dead.append(token)
        else:
            logger.warning('Push to a device failed: %s', result.exception)
    return dead
