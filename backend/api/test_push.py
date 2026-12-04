from datetime import date
from unittest import mock

from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from accounts.models import AuditLog

from . import push
from .models import DeviceToken, Notification, Task, TaskAssignment, TaskKey, Team, TeamMembership
from .tests import _make_user

User = get_user_model()

TOKEN_A = 'fcm-token-a-' + 'x' * 40
TOKEN_B = 'fcm-token-b-' + 'y' * 40


def _user(name):
    # A standard, activated user with E2EE keys (the database needs all keys or none).
    return _make_user(name)


class DeviceEndpointTests(APITestCase):
    """`POST /api/devices/` and `POST /api/devices/unregister/`."""

    @classmethod
    def setUpTestData(cls):
        cls.ana, cls.ben = _user('ana'), _user('ben')

    def register(self, user, token=TOKEN_A):
        self.client.force_authenticate(user)
        return self.client.post('/api/devices/', {'token': token}, format='json')

    def unregister(self, user, token=TOKEN_A):
        self.client.force_authenticate(user)
        return self.client.post('/api/devices/unregister/', {'token': token}, format='json')

    def test_requires_authentication(self):
        self.assertEqual(self.client.post('/api/devices/', {'token': TOKEN_A}).status_code, 401)
        self.assertEqual(
            self.client.post('/api/devices/unregister/', {'token': TOKEN_A}).status_code, 401
        )

    def test_register_is_idempotent_and_audited_without_the_token(self):
        self.assertEqual(self.register(self.ana).status_code, 201)
        self.assertEqual(self.register(self.ana).status_code, 200)
        self.assertEqual(DeviceToken.objects.get().user, self.ana)
        entries = AuditLog.objects.filter(action=AuditLog.Action.DEVICE_REGISTERED)
        self.assertEqual(entries.count(), 1)
        self.assertNotIn(TOKEN_A, str(entries.get().details))

    def test_same_phone_new_account_moves_the_token(self):
        self.register(self.ana)
        self.assertEqual(self.register(self.ben).status_code, 200)
        self.assertEqual(DeviceToken.objects.get().user, self.ben)

    def test_unregister_only_removes_my_own(self):
        self.register(self.ana)
        self.assertEqual(self.unregister(self.ben).status_code, 204)
        self.assertTrue(DeviceToken.objects.exists())
        self.assertEqual(self.unregister(self.ana).status_code, 204)
        self.assertFalse(DeviceToken.objects.exists())
        self.assertEqual(
            AuditLog.objects.filter(action=AuditLog.Action.DEVICE_REMOVED).count(), 1
        )

    def test_rejects_bad_tokens(self):
        self.assertEqual(self.register(self.ana, 'short').status_code, 400)
        self.assertEqual(self.register(self.ana, 'x' * 513).status_code, 400)


class PushTests(APITestCase):
    """Notifications become pushes after commit; nothing about the task's content."""

    @classmethod
    def setUpTestData(cls):
        cls.x, cls.y = _user('x'), _user('y')
        team = Team.objects.create(name='Group A', created_by=cls.x)
        TeamMembership.objects.create(user=cls.x, team=team, role=TeamMembership.Role.OWNER)
        TeamMembership.objects.create(user=cls.y, team=team)
        cls.task = Task.objects.create(
            team=team, created_by=cls.x, ciphertext='c', nonce='n',
            start_date=date(2026, 12, 1), end_date=date(2026, 12, 2),
        )
        TaskAssignment.objects.create(task=cls.task, assigned_by=cls.x, assignee=cls.y)
        for reader in (cls.x, cls.y):
            TaskKey.objects.create(
                task=cls.task, user=reader, encrypted_key='k', key_nonce='n', wrapped_by=cls.x
            )

    def test_off_in_tests(self):
        self.assertEqual(settings.FIREBASE_CREDENTIALS_FILE, '')
        self.assertFalse(push.is_enabled())

    def test_completing_pushes_to_everyone_else_after_commit(self):
        self.client.force_authenticate(self.y)
        with mock.patch.object(push, 'is_enabled', return_value=True), \
                mock.patch.object(push, '_start') as start, \
                self.captureOnCommitCallbacks(execute=True):
            res = self.client.patch(
                f'/api/tasks/{self.task.id}/', {'status': 'done'}, format='json'
            )
        self.assertEqual(res.status_code, 200, res.content)
        notification = Notification.objects.get(type=Notification.Type.COMPLETED)
        start.assert_called_once_with([{
            'user_id': self.x.id,
            'title': 'Task completed',
            'body': 'y completed a task',
            'data': {
                'type': 'completed',
                'task_id': str(self.task.id),
                'notification_id': str(notification.id),
            },
        }])

    def test_nothing_pushed_when_the_request_fails(self):
        self.client.force_authenticate(self.y)
        with mock.patch.object(push, 'is_enabled', return_value=True), \
                mock.patch.object(push, '_start') as start, \
                self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f'/api/tasks/{self.task.id}/', {'status': 'nope'}, format='json')
        start.assert_not_called()

    def test_deliver_sends_to_each_phone_and_drops_dead_tokens(self):
        DeviceToken.objects.create(user=self.x, token=TOKEN_A)
        DeviceToken.objects.create(user=self.x, token=TOKEN_B)
        pushes = [
            {'user_id': self.x.id, 'title': 't', 'body': 'b', 'data': {}},
            {'user_id': self.y.id, 'title': 't', 'body': 'b', 'data': {}},  # no phone
        ]
        with mock.patch.object(push, '_send', return_value=[TOKEN_B]) as send:
            push.deliver(pushes)
        send.assert_called_once()
        self.assertEqual(sorted(send.call_args.args[0]), sorted([TOKEN_A, TOKEN_B]))
        self.assertEqual(list(DeviceToken.objects.values_list('token', flat=True)), [TOKEN_A])

    def test_one_failed_push_does_not_stop_the_rest(self):
        DeviceToken.objects.create(user=self.x, token=TOKEN_A)
        DeviceToken.objects.create(user=self.y, token=TOKEN_B)
        pushes = [
            {'user_id': self.x.id, 'title': 't', 'body': 'b', 'data': {}},
            {'user_id': self.y.id, 'title': 't', 'body': 'b', 'data': {}},
        ]
        with mock.patch.object(push, '_send', side_effect=[RuntimeError('fcm down'), []]) as send, \
                self.assertLogs('api.push', 'ERROR'):
            push.deliver(pushes)
        self.assertEqual(send.call_count, 2)


class NotificationListEndpointTests(APITestCase):
    """`GET /api/notifications/`: my notifications, newest first, no task content."""

    @classmethod
    def setUpTestData(cls):
        cls.x, cls.y = _user('x'), _user('y')
        team = Team.objects.create(name='Group A', created_by=cls.x)
        TeamMembership.objects.create(user=cls.x, team=team, role=TeamMembership.Role.OWNER)
        TeamMembership.objects.create(user=cls.y, team=team)
        cls.task = Task.objects.create(
            team=team, created_by=cls.x, ciphertext='c', nonce='n',
            start_date=date(2026, 12, 1), end_date=date(2026, 12, 2),
        )
        cls.older = Notification.objects.create(
            user=cls.y, task=cls.task, type=Notification.Type.ASSIGNED, actor=cls.x
        )
        cls.newer = Notification.objects.create(
            user=cls.y, task=cls.task, type=Notification.Type.COMPLETED, actor=None
        )
        Notification.objects.create(  # someone else's
            user=cls.x, task=cls.task, type=Notification.Type.REVIEW_REQUESTED, actor=cls.y
        )

    def test_requires_authentication(self):
        self.assertEqual(self.client.get('/api/notifications/').status_code, 401)

    def test_lists_only_mine_newest_first(self):
        self.client.force_authenticate(self.y)
        res = self.client.get('/api/notifications/')
        self.assertEqual(res.status_code, 200, res.content)
        body = res.json()
        self.assertEqual([n['id'] for n in body], [self.newer.id, self.older.id])
        self.assertEqual(
            body[1],
            {
                'id': self.older.id,
                'type': 'assigned',
                'task': self.task.id,
                'actor': {'id': self.x.id, 'username': 'x', 'image_url': ''},
                'is_read': False,
                'created_at': body[1]['created_at'],
            },
        )
        self.assertIsNone(body[0]['actor'])
