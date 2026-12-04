import base64
import json
from io import StringIO

from django.core.management import call_command
from django.db.models import Count, F
from django.test import TestCase

from accounts.audit import verify_audit_chain
from accounts.models import User
from api.management.commands.seed_demo import SEED_FILE
from api.models import Notification, Task, TaskAssignment, TaskKey, TeamMembership

SEED = json.loads(SEED_FILE.read_text(encoding='utf-8'))


class SeedDemoCommandTests(TestCase):
    def seed(self, *args) -> str:
        out = StringIO()
        call_command('seed_demo', *args, stdout=out)
        return out.getvalue()

    def test_loads_demo_data_once(self):
        counts = f"{len(SEED['users'])} users, {len(SEED['teams'])} teams and {len(SEED['tasks'])} tasks"
        self.assertIn(f'Loaded {counts}', self.seed())
        self.assertIn('already loaded', self.seed())
        self.assertEqual(User.objects.count(), len(SEED['users']))
        self.assertEqual(Task.objects.count(), len(SEED['tasks']))

    def test_reset_loads_it_again(self):
        self.seed()
        self.assertIn('Emptied the database', self.seed('--reset'))
        self.assertEqual(Task.objects.count(), len(SEED['tasks']))

    def test_accounts_are_ready_to_log_in(self):
        self.seed()
        for user in User.objects.all():
            self.assertTrue(user.password.startswith('argon2'))
            self.assertFalse(user.check_password('DemoPass123!'))
            self.assertEqual(user.role, User.Role.USER)
            self.assertTrue(user.is_activated)
            self.assertEqual(len(base64.b64decode(user.public_key)), 32)
            self.assertEqual(len(base64.b64decode(user.encrypted_private_key)), 48)
        ranks = {record['username']: record['rank'] for record in SEED['users']}
        for user in User.objects.all():
            self.assertEqual(user.rank, ranks[user.username])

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

    def test_chains_follow_the_delegation_rules(self):
        self.seed()
        self.assertEqual(
            TeamMembership.objects.count(),
            TeamMembership.objects.values('user').distinct().count(),
            'a user can be in one team only',
        )
        for task in Task.objects.all():
            rows = list(task.assignments.select_related('assigned_by', 'assignee'))
            assignees = [row.assignee_id for row in rows]
            self.assertEqual(len(assignees), len(set(assignees)), f'{task.pk}: someone got it twice')
            self.assertNotIn(task.created_by_id, {row.assignee_id for row in rows if row.assigned_by_id})
            self.assertLessEqual(task.delegation_count, Task.MAX_DELEGATIONS)
            # Each delegation hands off one holder's place, so it's one distinct parent.
            parents = {row.parent_id for row in rows if row.parent_id}
            self.assertEqual(task.delegation_count, len(parents))
            for row in rows:
                if row.parent_id:
                    self.assertGreater(row.assignee.rank, row.assigned_by.rank)
                    self.assertEqual(row.parent.state, TaskAssignment.State.DELEGATED)
                if not row.via_team_id and row.assigned_by_id:
                    self.assertTrue(row.assignee.teams.filter(pk=task.team_id).exists())

    def test_covers_every_kind_of_chain(self):
        self.seed()
        tasks = Task.objects.all()
        self.assertTrue(tasks.filter(delegation_count=Task.MAX_DELEGATIONS).exists())
        self.assertEqual(
            set(tasks.values_list('status', flat=True)), {'todo', 'in-progress', 'in-review', 'done'}
        )
        group_rows = TaskAssignment.objects.filter(via_team__isnull=False)
        # Handed to another team as a group, and a group member passing their slot on.
        self.assertTrue(group_rows.exclude(via_team=F('task__team')).exists())
        self.assertTrue(group_rows.filter(parent__via_team__isnull=False).exists())
        # A branch: one holder handing it to several people at once.
        self.assertTrue(
            TaskAssignment.objects.filter(parent__isnull=False)
            .values('parent')
            .annotate(n=Count('id'))
            .filter(n__gt=1)
            .exists()
        )

    def test_completed_tasks_notify_everyone_else_in_chain(self):
        self.seed()
        done_tasks = Task.objects.filter(status='done')
        self.assertTrue(done_tasks.exists())
        for task in done_tasks:
            involved = {task.created_by_id}
            for assigned_by, assignee in task.assignments.values_list('assigned_by', 'assignee'):
                involved.update((assigned_by, assignee))
            involved.discard(None)
            involved.discard(task.completed_by_id)
            notified = set(
                Notification.objects.filter(task=task, type='completed').values_list('user', flat=True)
            )
            self.assertEqual(notified, involved)

    def test_audit_chain_stays_intact(self):
        self.seed()
        self.assertTrue(verify_audit_chain())

