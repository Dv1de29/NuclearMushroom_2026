from datetime import date, timedelta

from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator
from django.test import TransactionTestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from config.asgi import application

from .models import Notification, Task, TaskAssignment, TaskKey, Team, TeamMembership
from .tests import _make_user


def _socket(token: str | None = None) -> WebsocketCommunicator:
    headers = [(b'authorization', f'Bearer {token}'.encode())] if token else []
    return WebsocketCommunicator(application, '/ws/notifications/', headers=headers)


class NotificationSocketTests(TransactionTestCase):
    """`ws/notifications/`: JWT in the handshake header, then live notifications."""

    def setUp(self):
        self.x = _make_user('x')
        self.y = _make_user('y')
        team = Team.objects.create(name='Group A', created_by=self.x)
        TeamMembership.objects.create(user=self.x, team=team, role=TeamMembership.Role.OWNER)
        TeamMembership.objects.create(user=self.y, team=team)
        self.task = Task.objects.create(
            team=team, created_by=self.x, ciphertext='c', nonce='n',
            start_date=date(2026, 12, 1), end_date=date(2026, 12, 2),
        )
        TaskAssignment.objects.create(task=self.task, assigned_by=self.x, assignee=self.y)
        for reader in (self.x, self.y):
            TaskKey.objects.create(
                task=self.task, user=reader, encrypted_key='k', key_nonce='n', wrapped_by=self.x
            )

    async def assert_closed_unauthorized(self, communicator):
        connected, _ = await communicator.connect()
        self.assertTrue(connected)
        self.assertEqual(await communicator.receive_output(), {'type': 'websocket.close', 'code': 4401})

    async def test_rejects_missing_invalid_and_non_standard_tokens(self):
        await self.assert_closed_unauthorized(_socket())
        await self.assert_closed_unauthorized(_socket('not-a-jwt'))
        admin = await sync_to_async(_make_user)('admin', role='admin')
        await self.assert_closed_unauthorized(_socket(str(AccessToken.for_user(admin))))
        unactivated = await sync_to_async(_make_user)('new', must_change_password=True)
        await self.assert_closed_unauthorized(_socket(str(AccessToken.for_user(unactivated))))

    async def test_delivers_my_notifications_only(self):
        mine = _socket(str(AccessToken.for_user(self.x)))
        theirs = _socket(str(AccessToken.for_user(self.y)))
        self.assertTrue((await mine.connect())[0])
        self.assertTrue((await theirs.connect())[0])

        # Y completes the task: X (the creator) is notified, Y isn't.
        def complete():
            client = APIClient()
            client.force_authenticate(self.y)
            return client.patch(f'/api/tasks/{self.task.id}/', {'status': 'done'}, format='json')

        response = await sync_to_async(complete)()
        self.assertEqual(response.status_code, 200, response.content)

        message = await mine.receive_json_from(timeout=2)
        notification = await sync_to_async(Notification.objects.get)(user=self.x)
        self.assertEqual(message['type'], 'notification')
        self.assertEqual(
            {k: message['notification'][k] for k in ('id', 'type', 'task', 'actor', 'is_read')},
            {
                'id': notification.id,
                'type': 'completed',
                'task': self.task.id,
                'actor': {'id': self.y.id, 'username': 'y', 'image_url': ''},
                'is_read': False,
            },
        )
        self.assertTrue(await theirs.receive_nothing(timeout=0.3))
        await mine.disconnect()
        await theirs.disconnect()

    async def test_closes_when_the_token_expires(self):
        token = AccessToken.for_user(self.x)
        token.set_exp(lifetime=timedelta(seconds=1))
        communicator = _socket(str(token))
        self.assertTrue((await communicator.connect())[0])
        self.assertEqual(
            await communicator.receive_output(timeout=3), {'type': 'websocket.close', 'code': 4401}
        )
