import base64
from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from accounts.audit import verify_audit_chain
from accounts.models import User
from api.models import Notification, Task, TaskAssignment, TaskKey, Team


class SeedDemoCommandTests(TestCase):
    def seed(self) -> str:
        out = StringIO()
        call_command('seed_demo', stdout=out)
        return out.getvalue()

    def test_loads_demo_data_once(self):
        self.assertIn('Loaded 5 users, 3 teams and 7 tasks', self.seed())
        self.assertIn('already loaded', self.seed())
        self.assertEqual(User.objects.count(), 5)
        self.assertEqual(Task.objects.count(), 7)

    def test_passwords_are_argon2_hashes_of_auth_secret(self):
        self.seed()
        for user in User.objects.all():
            self.assertTrue(user.password.startswith('argon2'))
            self.assertFalse(user.check_password('DemoPass123!'))
            self.assertEqual(len(base64.b64decode(user.public_key)), 32)
            self.assertEqual(len(base64.b64decode(user.encrypted_private_key)), 48)

    def test_every_reader_has_exactly_one_key(self):
        self.seed()
        for task in Task.objects.all():
            readers = {task.created_by_id} | set(
                task.assignments.values_list('assignee_id', flat=True)
            )
            key_users = list(task.keys.values_list('user_id', flat=True))
            self.assertEqual(sorted(key_users), sorted(readers))
        for key in TaskKey.objects.all():
            self.assertEqual(len(base64.b64decode(key.encrypted_key)), 48)

    def test_branching_chain_and_limits(self):
        self.seed()
        qa = Team.objects.get(name='QA Squad')
        branching = Task.objects.get(delegation_count=2, status='in-progress')
        group_rows = branching.assignments.filter(via_team=qa)
        self.assertEqual(group_rows.count(), 3)
        self.assertEqual(
            TaskAssignment.objects.filter(parent__task=branching, parent__assignee__username='bob').count(),
            2,
        )
        self.assertTrue(Task.objects.filter(delegation_count=3).exists())

    def test_completed_task_notifies_everyone_else_in_chain(self):
        self.seed()
        done = Task.objects.get(status='done')
        notified = set(
            Notification.objects.filter(task=done, type='completed').values_list('user__username', flat=True)
        )
        self.assertEqual(notified, {'bob', 'carol'})
        self.assertEqual(done.completed_by.username, 'dave')

    def test_audit_chain_stays_intact(self):
        self.seed()
        self.assertTrue(verify_audit_chain())
