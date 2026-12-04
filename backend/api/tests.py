from datetime import date

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import F
from django.test import TestCase

from .models import Task, TaskAssignment, TaskKey, Team, TeamMembership

User = get_user_model()


class TaskModelConstraintTests(TestCase):
    """The rules the database enforces by itself, even if an endpoint forgets."""

    @classmethod
    def setUpTestData(cls):
        cls.x, cls.y, cls.z = (
            User.objects.create_user(
                email=f'{name}@example.com', username=name, password='unused-in-tests'
            )
            for name in ('x', 'y', 'z')
        )
        cls.team = Team.objects.create(name='Group A', created_by=cls.x)

    def make_task(self, **overrides):
        fields = {
            'team': self.team,
            'created_by': self.x,
            'ciphertext': 'Y2lwaGVydGV4dA==',
            'nonce': 'A' * 32,
            'start_date': date(2026, 12, 4),
            'end_date': date(2026, 12, 5),
        }
        fields.update(overrides)
        return Task.objects.create(**fields)

    def assert_rejected(self, create):
        with self.assertRaises(IntegrityError), transaction.atomic():
            create()

    def test_defaults_match_the_app(self):
        task = self.make_task()
        self.assertEqual(task.status, 'todo')
        self.assertEqual(task.priority, 'medium')
        self.assertEqual(task.progress, 0)
        self.assertEqual(task.delegation_count, 0)

    def test_status_values_use_the_apps_spelling(self):
        self.assertEqual(
            [value for value, _ in Task.Status.choices],
            ['todo', 'in-progress', 'in-review', 'done'],
        )

    def test_team_membership_is_unique(self):
        TeamMembership.objects.create(user=self.y, team=self.team)
        self.assert_rejected(lambda: TeamMembership.objects.create(user=self.y, team=self.team))
        self.assertEqual(list(self.y.teams.all()), [self.team])

    def test_progress_cannot_exceed_100(self):
        self.assert_rejected(lambda: self.make_task(progress=101))

    def test_end_date_cannot_be_before_start_date(self):
        self.assert_rejected(
            lambda: self.make_task(start_date=date(2026, 12, 5), end_date=date(2026, 12, 4))
        )

    def test_at_most_three_delegations(self):
        task = self.make_task(delegation_count=Task.MAX_DELEGATIONS)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Task.objects.filter(pk=task.pk).update(delegation_count=F('delegation_count') + 1)

    def test_nobody_receives_the_same_task_twice(self):
        task = self.make_task()
        first = TaskAssignment.objects.create(task=task, assigned_by=self.x, assignee=self.y)
        TaskAssignment.objects.create(task=task, assigned_by=self.y, assignee=self.z, parent=first)
        self.assert_rejected(
            lambda: TaskAssignment.objects.create(task=task, assigned_by=self.z, assignee=self.y)
        )

    def test_cannot_assign_to_yourself(self):
        task = self.make_task()
        self.assert_rejected(
            lambda: TaskAssignment.objects.create(task=task, assigned_by=self.x, assignee=self.x)
        )

    def test_one_key_per_reader(self):
        task = self.make_task()
        key = {'task': task, 'user': self.y, 'wrapped_by': self.x,
               'encrypted_key': 'k' * 64, 'key_nonce': 'n' * 32}
        TaskKey.objects.create(**key)
        self.assert_rejected(lambda: TaskKey.objects.create(**key))

    def test_deleting_a_task_removes_its_chain_and_keys(self):
        task = self.make_task()
        first = TaskAssignment.objects.create(task=task, assigned_by=self.x, assignee=self.y)
        TaskAssignment.objects.create(task=task, assigned_by=self.y, assignee=self.z, parent=first)
        TaskKey.objects.create(task=task, user=self.y, wrapped_by=self.x,
                               encrypted_key='k' * 64, key_nonce='n' * 32)
        task.delete()
        self.assertFalse(TaskAssignment.objects.exists())
        self.assertFalse(TaskKey.objects.exists())
