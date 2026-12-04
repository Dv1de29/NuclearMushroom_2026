import base64
from datetime import date

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import F
from django.test import TestCase
from rest_framework.test import APITestCase

from accounts.models import AuditLog

from .models import (
    Notification,
    Task,
    TaskAssignment,
    TaskKey,
    TaskLog,
    Team,
    TeamMembership,
)

User = get_user_model()


def _b64(size: int, fill: int) -> str:
    return base64.b64encode(bytes([fill]) * size).decode('ascii')


def _make_user(
    name: str,
    *,
    role: str = 'user',
    rank: int = 1,
    must_change_password: bool = False,
    with_keys: bool = True,
    public_key: str | None = None,
):
    key_kwargs = (
        {
            'public_key': public_key or f'{name}-public-key',
            'encrypted_private_key': f'{name}-enc-private-key',
            'private_key_nonce': f'{name}-private-key-nonce',
        }
        if with_keys
        else {
            'public_key': None,
            'encrypted_private_key': None,
            'private_key_nonce': None,
        }
    )
    return User.objects.create_user(
        email=f'{name}@example.com',
        username=name,
        password='unused-in-tests',
        role=role,
        rank=rank,
        must_change_password=must_change_password,
        **key_kwargs,
    )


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
        self.assertEqual(task.delegation_count, 0)

    def test_status_values_use_the_apps_spelling(self):
        self.assertEqual(
            [value for value, _ in Task.Status.choices],
            ['todo', 'in-progress', 'in-review', 'done'],
        )

    def test_team_membership_is_unique(self):
        TeamMembership.objects.create(user=self.y, team=self.team)
        self.assert_rejected(lambda: TeamMembership.objects.create(user=self.y, team=self.team))
        other_team = Team.objects.create(name='Group B', created_by=self.x)
        self.assert_rejected(lambda: TeamMembership.objects.create(user=self.y, team=other_team))
        self.assertEqual(list(self.y.teams.all()), [self.team])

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


class TeamEndpointTests(APITestCase):
    """`/api/teams/`: admin-only creation & membership mutations; single team per user."""

    @classmethod
    def setUpTestData(cls):
        cls.admin = _make_user('admin', role='admin', rank=1)
        cls.ana = _make_user('ana', role='user', rank=1)
        cls.ben = _make_user('ben', role='user', rank=2)
        cls.cara = _make_user('cara', role='user', rank=3)

    def create_team(self, user=None, name='Design'):
        self.client.force_authenticate(user or self.admin)
        res = self.client.post('/api/teams/', {'name': name}, format='json')
        self.assertEqual(res.status_code, 201, res.content)
        return res.json()

    def test_requires_authentication(self):
        self.assertEqual(self.client.get('/api/teams/').status_code, 401)
        self.assertEqual(self.client.post('/api/teams/', {'name': 'X'}).status_code, 401)

    def test_regular_user_cannot_create_team(self):
        self.client.force_authenticate(self.ana)
        res = self.client.post('/api/teams/', {'name': 'Shadow'}, format='json')
        self.assertEqual(res.status_code, 403)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditLog.Action.ACCESS_DENIED, actor=self.ana
            ).exists()
        )

    def test_admin_create_does_not_add_admin_as_member_and_audits(self):
        team = self.create_team(self.admin, name='  Design  ')

        self.assertEqual(team['name'], 'Design')
        self.assertEqual(team['created_by'], self.admin.id)
        self.assertEqual(team['members'], [])
        self.assertFalse(TeamMembership.objects.filter(user=self.admin).exists())

        # Admin can create multiple teams cleanly.
        second = self.create_team(self.admin, name='Backend')
        self.assertEqual(second['name'], 'Backend')

        entry = AuditLog.objects.filter(action=AuditLog.Action.TEAM_CREATED).first()
        self.assertEqual(entry.actor, self.admin)
        self.assertEqual(entry.details, {'team_id': team['id']})

    def test_create_rejects_blank_name(self):
        self.client.force_authenticate(self.admin)
        res = self.client.post('/api/teams/', {'name': '   '}, format='json')
        self.assertEqual(res.status_code, 400)

    def test_list_and_detail_admin_sees_all_users_see_only_theirs(self):
        design = self.create_team(self.admin, 'Design')
        backend = self.create_team(self.admin, 'Backend')
        TeamMembership.objects.create(user=self.ana, team_id=design['id'])
        TeamMembership.objects.create(user=self.ben, team_id=backend['id'])

        # Admin sees all teams and can inspect any team.
        self.client.force_authenticate(self.admin)
        admin_listed = self.client.get('/api/teams/').json()
        self.assertEqual({t['id'] for t in admin_listed}, {design['id'], backend['id']})
        self.assertEqual(self.client.get(f"/api/teams/{backend['id']}/").status_code, 200)

        # Standard user only sees their own team.
        self.client.force_authenticate(self.ana)
        listed = self.client.get('/api/teams/').json()
        self.assertEqual([t['id'] for t in listed], [design['id']])
        self.assertEqual(self.client.get(f"/api/teams/{design['id']}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/teams/{backend['id']}/").status_code, 404)

    def test_admin_adds_members_and_enforces_single_team(self):
        team = self.create_team(self.admin, 'Design')
        other = self.create_team(self.admin, 'Backend')
        url = f"/api/teams/{team['id']}/members/"

        self.client.force_authenticate(self.admin)
        res = self.client.post(url, {'email': 'BEN@example.com'}, format='json')
        self.assertEqual(res.status_code, 201, res.content)
        res = self.client.post(url, {'username': 'cara', 'role': 2}, format='json')
        self.assertEqual(res.status_code, 201, res.content)

        members = res.json()['members']
        self.assertEqual([m['id'] for m in members], [self.ben.id, self.cara.id])
        self.assertEqual([m['role'] for m in members], [3, 2])
        self.assertEqual([m['rank'] for m in members], [2, 3])
        self.assertEqual([m['role_label'] for m in members], ['Member 1', 'Team lead'])

        # Adding Ben to a second team is rejected by single-team rule.
        res = self.client.post(
            f"/api/teams/{other['id']}/members/", {'username': 'ben'}, format='json'
        )
        self.assertEqual(res.status_code, 400)

        # Ben now sees Design too.
        self.client.force_authenticate(self.ben)
        self.assertEqual([t['id'] for t in self.client.get('/api/teams/').json()], [team['id']])

        entry = AuditLog.objects.filter(action=AuditLog.Action.TEAM_MEMBER_ADDED).last()
        self.assertEqual(entry.actor, self.admin)
        self.assertEqual(
            entry.details, {'team_id': team['id'], 'member_id': self.cara.id, 'role': 2}
        )

        # Owners / out-of-range roles can't be added this way.
        self.client.force_authenticate(self.admin)
        dan = _make_user('dan', role='user', rank=4)
        for role in (1, 0, 7, 'owner'):
            res = self.client.post(url, {'username': 'dan', 'role': role}, format='json')
            self.assertEqual(res.status_code, 400, role)
        self.assertFalse(TeamMembership.objects.filter(user=dan).exists())

    def test_add_member_errors_and_user_forbidden(self):
        team = self.create_team(self.admin)
        url = f"/api/teams/{team['id']}/members/"
        self.client.force_authenticate(self.admin)
        self.client.post(url, {'username': 'ana'}, format='json')

        # Unknown user, both or neither identifier, already in this team.
        self.assertEqual(self.client.post(url, {'email': 'nobody@example.com'}).status_code, 400)
        self.assertEqual(
            self.client.post(url, {'email': 'ben@example.com', 'username': 'ben'}).status_code,
            400,
        )
        self.assertEqual(self.client.post(url, {}).status_code, 400)
        self.assertEqual(self.client.post(url, {'username': 'ana'}).status_code, 400)

        # Standard users (whether member or outsider) are forbidden from adding members.
        self.client.force_authenticate(self.ana)
        self.assertEqual(self.client.post(url, {'username': 'ben'}).status_code, 403)
        self.client.force_authenticate(self.cara)
        self.assertEqual(self.client.post(url, {'username': 'ben'}).status_code, 403)


class TaskReadEndpointTests(APITestCase):
    """`GET /api/tasks/` and `/api/tasks/<id>/`: only tasks with a key for me, as ciphertext."""

    @classmethod
    def setUpTestData(cls):
        cls.x = _make_user('x', rank=1)
        cls.y = _make_user('y', rank=2)
        cls.z = _make_user('z', rank=3)
        cls.admin = _make_user('admin', role='admin', rank=1)
        cls.pending = _make_user('pending', rank=2, must_change_password=True, with_keys=False)
        cls.team = Team.objects.create(name='Group A', created_by=cls.admin)
        # X creates the task and assigns it to Y; both get a locked copy of the key.
        cls.task = Task.objects.create(
            team=cls.team,
            created_by=cls.x,
            ciphertext='Y2lwaGVydGV4dA==',
            nonce='bm9uY2U=',
            start_date=date(2026, 12, 1),
            end_date=date(2026, 12, 5),
            priority=Task.Priority.HIGH,
            status=Task.Status.IN_PROGRESS,
        )
        cls.assignment = TaskAssignment.objects.create(
            task=cls.task, assigned_by=cls.x, assignee=cls.y
        )
        for reader, tag in ((cls.x, 'x'), (cls.y, 'y')):
            TaskKey.objects.create(
                task=cls.task,
                user=reader,
                encrypted_key=f'key-for-{tag}',
                key_nonce=f'nonce-for-{tag}',
                wrapped_by=cls.x,
            )

    def test_requires_authentication(self):
        self.assertEqual(self.client.get('/api/tasks/').status_code, 401)
        self.assertEqual(self.client.get(f'/api/tasks/{self.task.id}/').status_code, 401)

    def test_list_returns_ciphertext_my_key_chain_and_users(self):
        self.client.force_authenticate(self.y)
        body = self.client.get('/api/tasks/').json()

        self.assertEqual(len(body['tasks']), 1)
        task = body['tasks'][0]
        self.assertEqual(task['id'], self.task.id)
        self.assertEqual(task['team'], self.team.id)
        self.assertEqual(task['team_name'], 'Group A')
        self.assertEqual(task['created_by'], self.x.id)
        self.assertEqual(task['ciphertext'], 'Y2lwaGVydGV4dA==')
        self.assertEqual(task['nonce'], 'bm9uY2U=')
        self.assertEqual(task['start_date'], '2026-12-01')
        self.assertEqual(task['end_date'], '2026-12-05')
        self.assertEqual((task['priority'], task['status']), ('high', 'in-progress'))
        self.assertNotIn('progress', task)
        self.assertNotIn('title', task)
        self.assertNotIn('description', task)

        # Only Y's own copy of the key, plus who locked it.
        self.assertEqual(
            task['task_key'],
            {
                'encrypted_key': 'key-for-y',
                'key_nonce': 'nonce-for-y',
                'wrapped_by': self.x.id,
                'wrapped_by_public_key': 'x-public-key',
            },
        )
        self.assertEqual(len(task['assignments']), 1)
        link = task['assignments'][0]
        self.assertEqual((link['assigned_by'], link['assignee'], link['parent']), (self.x.id, self.y.id, None))
        self.assertEqual(link['state'], 'working')

        self.assertEqual(
            body['users'],
            [
                {
                    'id': self.x.id,
                    'username': 'x',
                    'image_url': '',
                    'public_key': 'x-public-key',
                    'rank': 1,
                    'role': 'user',
                    'team': None,
                    'has_e2ee_keys': True,
                },
                {
                    'id': self.y.id,
                    'username': 'y',
                    'image_url': '',
                    'public_key': 'y-public-key',
                    'rank': 2,
                    'role': 'user',
                    'team': None,
                    'has_e2ee_keys': True,
                },
            ],
        )

    def test_creator_gets_their_own_key(self):
        self.client.force_authenticate(self.x)
        task = self.client.get('/api/tasks/').json()['tasks'][0]
        self.assertEqual(task['task_key']['encrypted_key'], 'key-for-x')

    def test_tasks_without_my_key_are_invisible(self):
        self.client.force_authenticate(self.z)
        self.assertEqual(self.client.get('/api/tasks/').json(), {'tasks': [], 'users': []})
        self.assertEqual(self.client.get(f'/api/tasks/{self.task.id}/').status_code, 404)

    def test_detail(self):
        self.client.force_authenticate(self.y)
        body = self.client.get(f'/api/tasks/{self.task.id}/').json()
        self.assertEqual(body['task']['id'], self.task.id)
        self.assertEqual(body['task']['task_key']['encrypted_key'], 'key-for-y')
        self.assertEqual([u['id'] for u in body['users']], [self.x.id, self.y.id])
        self.assertEqual(self.client.get('/api/tasks/999999/').status_code, 404)

    def test_list_query_count_does_not_grow_with_tasks(self):
        self.client.force_authenticate(self.x)
        for _ in range(5):
            extra = Task.objects.create(
                team=self.team, created_by=self.x, ciphertext='Yw==', nonce='bg==',
                start_date=date(2026, 12, 1), end_date=date(2026, 12, 2),
            )
            TaskKey.objects.create(
                task=extra, user=self.x, encrypted_key='k', key_nonce='n', wrapped_by=self.x
            )
        # Tasks, my keys (+ who locked them), assignments, users, user teams: fixed O(1).
        with self.assertNumQueries(5):
            res = self.client.get('/api/tasks/')
        self.assertEqual(len(res.json()['tasks']), 6)

    def test_admin_and_unactivated_users_are_blocked_from_tasks(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get('/api/tasks/').status_code, 403)
        self.assertEqual(self.client.get(f'/api/tasks/{self.task.id}/').status_code, 403)

        self.client.force_authenticate(self.pending)
        res = self.client.get('/api/tasks/')
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()['code'], 'setup_required')


class TaskCreateEndpointTests(APITestCase):
    """`POST /api/tasks/`: encrypted content, one key per reader, team rules."""

    @classmethod
    def setUpTestData(cls):
        cls.admin = _make_user('admin', role='admin', rank=1)
        cls.x = _make_user('x', rank=1)
        cls.y = _make_user('y', rank=2)
        cls.z = _make_user('z', rank=3)
        cls.outsider = _make_user('outsider', rank=2)
        cls.pending = _make_user('pending', rank=2, must_change_password=True, with_keys=False)
        cls.team = Team.objects.create(name='Group A', created_by=cls.admin)
        for member in (cls.x, cls.y, cls.z, cls.pending):
            TeamMembership.objects.create(user=member, team=cls.team)

    def key_for(self, user, fill=0x10):
        return {'user': user.id, 'encrypted_key': _b64(48, fill), 'key_nonce': _b64(24, fill)}

    def payload(self, **overrides):
        data = {
            'ciphertext': _b64(40, 0x01),
            'nonce': _b64(24, 0x02),
            'start_date': '2026-12-01',
            'end_date': '2026-12-05',
            'priority': 'high',
            'status': 'todo',
            'assignees': [self.y.id, self.z.id],
            'keys': [self.key_for(self.x), self.key_for(self.y, 0x11), self.key_for(self.z, 0x12)],
        }
        data.update(overrides)
        return data

    def post(self, data, user=None):
        self.client.force_authenticate(user or self.x)
        return self.client.post('/api/tasks/', data, format='json')

    def test_requires_authentication(self):
        self.assertEqual(self.client.post('/api/tasks/', self.payload(), format='json').status_code, 401)

    def test_creates_task_keys_chain_log_and_notifications(self):
        res = self.post(self.payload())
        self.assertEqual(res.status_code, 201, res.content)
        body = res.json()
        task = Task.objects.get(pk=body['task']['id'])

        self.assertEqual(task.created_by, self.x)
        self.assertEqual(task.team, self.team)
        self.assertEqual(task.ciphertext, _b64(40, 0x01))
        self.assertEqual((task.priority, task.status, task.delegation_count), ('high', 'todo', 0))
        self.assertIsNone(task.completed_at)

        keys = {key.user_id: key for key in task.keys.all()}
        self.assertEqual(set(keys), {self.x.id, self.y.id, self.z.id})
        self.assertTrue(all(key.wrapped_by_id == self.x.id for key in keys.values()))

        links = list(task.assignments.order_by('id'))
        self.assertEqual([(l.assigned_by_id, l.assignee_id, l.parent_id) for l in links],
                         [(self.x.id, self.y.id, None), (self.x.id, self.z.id, None)])

        self.assertEqual(
            list(task.logs.values_list('event', 'target_user')),
            [('created', None), ('assigned', self.y.id), ('assigned', self.z.id)],
        )
        self.assertEqual(
            sorted(Notification.objects.filter(task=task).values_list('user', 'type')),
            sorted([(self.y.id, 'assigned'), (self.z.id, 'assigned')]),
        )

        # The answer is the creator's view of the new task.
        self.assertEqual(body['task']['task_key']['encrypted_key'], _b64(48, 0x10))
        self.assertEqual(len(body['task']['assignments']), 2)
        self.assertEqual([u['id'] for u in body['users']], [self.x.id, self.y.id, self.z.id])

        # Assignees can now read it.
        self.client.force_authenticate(self.y)
        self.assertEqual([t['id'] for t in self.client.get('/api/tasks/').json()['tasks']], [task.id])

    def test_creates_task_without_assignees_held_by_me(self):
        res = self.post(self.payload(assignees=[], keys=[self.key_for(self.x)]))
        self.assertEqual(res.status_code, 201, res.content)
        [root] = res.json()['task']['assignments']
        self.assertEqual(
            (root['assigned_by'], root['assignee'], root['parent'], root['state']),
            (None, self.x.id, None, 'working'),
        )
        # Holding it, I can delegate it to the team.
        self.client.force_authenticate(self.x)
        res = self.client.get('/api/users/canDelegate/', {'task_id': root['task']})
        self.assertEqual([u['username'] for u in res.json()], ['y', 'z'])

    def test_root_rows_only_at_the_top_of_the_chain(self):
        task = Task.objects.create(
            team=self.team, created_by=self.x, ciphertext='c', nonce='n',
            start_date=date(2026, 12, 1), end_date=date(2026, 12, 1),
        )
        root = TaskAssignment.objects.create(task=task, assigned_by=None, assignee=self.x)
        with self.assertRaises(IntegrityError), transaction.atomic():
            TaskAssignment.objects.create(task=task, assigned_by=None, assignee=self.y, parent=root)

    def test_done_at_creation_records_completion(self):
        res = self.post(self.payload(status='done'))
        self.assertEqual(res.status_code, 201, res.content)
        task = Task.objects.get(pk=res.json()['task']['id'])
        self.assertEqual(task.completed_by, self.x)
        self.assertIsNotNone(task.completed_at)

    def test_task_goes_to_my_team_whatever_is_sent(self):
        other = Team.objects.create(name='Other', created_by=self.outsider)
        TeamMembership.objects.create(user=self.outsider, team=other)
        res = self.post(self.payload(team=other.id))
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(Task.objects.get(pk=res.json()['task']['id']).team, self.team)

    def test_single_team_returned_on_user_endpoint(self):
        later = Team.objects.create(name='Later', created_by=self.admin)
        with self.assertRaises(IntegrityError), transaction.atomic():
            TeamMembership.objects.create(user=self.x, team=later)
        self.assertEqual(Team.of_user(self.x), self.team)
        self.client.force_authenticate(self.x)
        me = self.client.get('/api/user/').json()
        self.assertEqual(me['team'], {'id': self.team.id, 'name': self.team.name})
        self.assertEqual(me['team_id'], self.team.id)

    def test_admin_cannot_create_task(self):
        res = self.post(self.payload(assignees=[], keys=[self.key_for(self.admin)]), self.admin)
        self.assertEqual(res.status_code, 403)

    def test_assignees_must_rank_the_same_as_me_or_lower(self):
        TeamMembership.objects.filter(user=self.x, team=self.team).update(
            role=TeamMembership.Role.MEMBER_2
        )
        TeamMembership.objects.filter(user=self.y, team=self.team).update(
            role=TeamMembership.Role.TEAM_LEAD
        )
        res = self.post(self.payload())  # y ranks above x
        self.assertEqual(res.status_code, 400)
        self.assertIn('assignees', res.json())
        res = self.post(
            self.payload(assignees=[self.z.id], keys=[self.key_for(self.x), self.key_for(self.z)])
        )
        self.assertEqual(res.status_code, 400)  # z is member 1, still above member 2
        TeamMembership.objects.filter(user=self.z, team=self.team).update(
            role=TeamMembership.Role.MEMBER_4
        )
        res = self.post(
            self.payload(assignees=[self.z.id], keys=[self.key_for(self.x), self.key_for(self.z)])
        )
        self.assertEqual(res.status_code, 201, res.content)

    def test_rejects_creator_without_team(self):
        res = self.post(
            self.payload(assignees=[], keys=[self.key_for(self.outsider)]), self.outsider
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn('team', res.json())

    def test_rejects_bad_assignees(self):
        cases = {
            'outsider': [self.y.id, self.outsider.id],
            'unactivated': [self.pending.id],
            'admin': [self.admin.id],
            'self': [self.x.id],
            'duplicate': [self.y.id, self.y.id],
            'unknown': [999999],
        }
        for name, assignees in cases.items():
            with self.subTest(name):
                res = self.post(self.payload(assignees=assignees))
                self.assertEqual(res.status_code, 400, res.content)
                self.assertIn('assignees', res.json())

    def test_requires_exactly_one_key_per_reader(self):
        cases = {
            'missing creator': [self.key_for(self.y), self.key_for(self.z)],
            'missing assignee': [self.key_for(self.x), self.key_for(self.y)],
            'extra reader': [
                self.key_for(self.x), self.key_for(self.y), self.key_for(self.z),
                self.key_for(self.outsider),
            ],
            'duplicate': [
                self.key_for(self.x), self.key_for(self.x), self.key_for(self.y),
                self.key_for(self.z),
            ],
        }
        for name, keys in cases.items():
            with self.subTest(name):
                res = self.post(self.payload(keys=keys))
                self.assertEqual(res.status_code, 400, res.content)
                self.assertIn('keys', res.json())

    def test_rejects_malformed_crypto_fields_and_dates(self):
        bad_key = {**self.key_for(self.x), 'encrypted_key': _b64(32, 0x10)}
        cases = {
            'ciphertext': {'ciphertext': 'not base64!'},
            'nonce': {'nonce': _b64(12, 0x02)},
            'keys': {'keys': [bad_key, self.key_for(self.y), self.key_for(self.z)]},
            'end_date': {'end_date': '2026-11-30'},
        }
        for field, overrides in cases.items():
            with self.subTest(field):
                res = self.post(self.payload(**overrides))
                self.assertEqual(res.status_code, 400, res.content)
                self.assertIn(field, res.json())
        self.assertFalse(Task.objects.exists())

    def test_plaintext_fields_are_ignored(self):
        res = self.post(self.payload(title='Secret title', description='Secret body'))
        self.assertEqual(res.status_code, 201, res.content)
        task = Task.objects.get(pk=res.json()['task']['id'])
        self.assertNotIn('Secret', str(task.__dict__))


class TaskUpdateEndpointTests(APITestCase):
    """`PATCH /api/tasks/<id>/`: who may edit, validation, status side effects."""

    @classmethod
    def setUpTestData(cls):
        cls.admin = _make_user('admin', role='admin', rank=1)
        cls.x = _make_user('x', rank=1)
        cls.y = _make_user('y', rank=2)
        cls.z = _make_user('z', rank=3)
        cls.outsider = _make_user('outsider', rank=2)
        cls.team = Team.objects.create(name='Group A', created_by=cls.admin)
        # X creates it and gives it to Y, who hands it on to Z.
        cls.task = Task.objects.create(
            team=cls.team,
            created_by=cls.x,
            ciphertext=_b64(40, 0x01),
            nonce=_b64(24, 0x02),
            start_date=date(2026, 12, 1),
            end_date=date(2026, 12, 5),
            priority=Task.Priority.MEDIUM,
            status=Task.Status.TODO,
        )
        cls.y_link = TaskAssignment.objects.create(
            task=cls.task, assigned_by=cls.x, assignee=cls.y,
            state=TaskAssignment.State.DELEGATED,
        )
        cls.z_link = TaskAssignment.objects.create(
            task=cls.task, assigned_by=cls.y, assignee=cls.z, parent=cls.y_link,
        )
        for reader in (cls.x, cls.y, cls.z):
            TaskKey.objects.create(
                task=cls.task, user=reader,
                encrypted_key=_b64(48, 0x10), key_nonce=_b64(24, 0x11), wrapped_by=cls.x,
            )

    def patch(self, data, user=None):
        self.client.force_authenticate(user or self.x)
        return self.client.patch(f'/api/tasks/{self.task.id}/', data, format='json')

    def test_requires_authentication(self):
        response = self.client.patch(f'/api/tasks/{self.task.id}/', {'priority': 'high'})
        self.assertEqual(response.status_code, 401)

    def test_who_can_edit(self):
        self.assertEqual(self.patch({'priority': 'high'}, self.outsider).status_code, 404)
        # Y handed it on: can still read it, but not edit it.
        self.assertEqual(self.patch({'priority': 'high'}, self.y).status_code, 403)
        self.assertEqual(self.patch({'priority': 'high'}, self.z).status_code, 200)
        self.assertEqual(self.patch({'priority': 'low'}, self.x).status_code, 200)
        self.task.refresh_from_db()
        self.assertEqual(self.task.priority, Task.Priority.LOW)

    def test_answers_like_detail(self):
        response = self.patch({'priority': 'high'})
        self.assertEqual(set(response.data), {'task', 'users'})
        self.assertEqual(response.data['task']['priority'], 'high')
        self.assertEqual(
            {u['id'] for u in response.data['users']}, {self.x.id, self.y.id, self.z.id}
        )

    def test_content_change_logs_field_names_only(self):
        new_ciphertext = _b64(56, 0x05)
        response = self.patch({'ciphertext': new_ciphertext, 'nonce': _b64(24, 0x06)}, self.z)
        self.assertEqual(response.status_code, 200)
        self.task.refresh_from_db()
        self.assertEqual(self.task.ciphertext, new_ciphertext)
        log = TaskLog.objects.get(task=self.task, event=TaskLog.Event.UPDATED)
        self.assertEqual(log.actor, self.z)
        self.assertEqual(log.details, {'fields': ['content']})
        self.assertNotIn(new_ciphertext, str(log.details))

    def test_validation(self):
        self.assertEqual(self.patch({}).status_code, 400)
        self.assertEqual(self.patch({'ciphertext': _b64(40, 0x05)}).status_code, 400)
        self.assertEqual(self.patch({'nonce': _b64(24, 0x05)}).status_code, 400)
        self.assertEqual(
            self.patch({'ciphertext': 'not base64!', 'nonce': _b64(24, 0x05)}).status_code, 400
        )
        self.assertEqual(self.patch({'status': 'archived'}).status_code, 400)
        # Checked against the dates already saved.
        self.assertEqual(self.patch({'end_date': '2026-11-30'}).status_code, 400)
        self.assertEqual(self.patch({'start_date': '2026-12-06'}).status_code, 400)
        self.assertEqual(self.patch({'start_date': '2026-12-03'}).status_code, 200)

    def test_plaintext_fields_are_ignored(self):
        response = self.patch({'title': 'Leaked title', 'priority': 'high'})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('title', response.data['task'])

    def test_other_status_changes_are_logged_as_updates(self):
        self.patch({'status': 'in-progress'}, self.z)
        self.assertTrue(
            TaskLog.objects.filter(
                task=self.task,
                actor=self.z,
                event=TaskLog.Event.UPDATED,
                details={'fields': ['status'], 'status': 'in-progress'},
            ).exists()
        )

    def test_admin_cannot_patch_task(self):
        self.assertEqual(self.patch({'priority': 'high'}, self.admin).status_code, 403)

    def test_review_notifies_the_creator(self):
        self.patch({'status': 'in-review'}, self.z)
        notification = Notification.objects.get(task=self.task)
        self.assertEqual(notification.user, self.x)
        self.assertEqual(notification.type, Notification.Type.REVIEW_REQUESTED)
        self.assertEqual(notification.actor, self.z)

    def test_done_records_completion_and_notifies_everyone_else(self):
        response = self.patch({'status': 'done'}, self.z)
        self.assertEqual(response.status_code, 200)
        self.task.refresh_from_db()
        self.assertEqual(self.task.completed_by, self.z)
        self.assertIsNotNone(self.task.completed_at)
        notified = set(
            Notification.objects.filter(
                task=self.task, type=Notification.Type.COMPLETED
            ).values_list('user', flat=True)
        )
        self.assertEqual(notified, {self.x.id, self.y.id})
        self.assertTrue(
            TaskLog.objects.filter(task=self.task, event=TaskLog.Event.COMPLETED).exists()
        )

        # Reopening clears the completion.
        self.patch({'status': 'todo'}, self.x)
        self.task.refresh_from_db()
        self.assertIsNone(self.task.completed_by)
        self.assertIsNone(self.task.completed_at)


class DelegationFixture(APITestCase):
    """
    Rank-based delegation fixture (lower number = higher seniority):
    - Group A: X (rank 1), L (rank 1), Y (rank 2), Z (rank 2), O (rank 2),
      T (rank 3), W (rank 5), pending (rank 4, unactivated / no keys).
    - Other team: outsider (rank 4), outsider2 (rank 5).
    - Mixed team: mixed_senior (rank 2), mixed_junior (rank 4).
    X created the task and gave it to Y, who handed it to Z (one delegation so far).
    Z is working on it; T and W never had it and have strictly higher rank numbers than Z.
    """

    @classmethod
    def setUpTestData(cls):
        cls.admin = _make_user('admin', role='admin', rank=1)
        cls.x = _make_user('x', rank=1)
        cls.l = _make_user('l', rank=1)
        cls.y = _make_user('y', rank=2)
        cls.z = _make_user('z', rank=2)
        cls.o = _make_user('o', rank=2)
        cls.t = _make_user('t', rank=3)
        cls.w = _make_user('w', rank=5)
        cls.pending = _make_user('pending', rank=4, must_change_password=True, with_keys=False)
        cls.outsider = _make_user('outsider', rank=4)
        cls.outsider2 = _make_user('outsider2', rank=5)
        cls.mixed_senior = _make_user('mixed_senior', rank=2)
        cls.mixed_junior = _make_user('mixed_junior', rank=4)

        cls.team = Team.objects.create(name='Group A', created_by=cls.admin)
        for person in (cls.x, cls.l, cls.y, cls.z, cls.o, cls.t, cls.w, cls.pending):
            TeamMembership.objects.create(user=person, team=cls.team)

        cls.other_team = Team.objects.create(name='Other', created_by=cls.admin)
        for person in (cls.outsider, cls.outsider2):
            TeamMembership.objects.create(user=person, team=cls.other_team)

        cls.mixed_team = Team.objects.create(name='Mixed', created_by=cls.admin)
        for person in (cls.mixed_senior, cls.mixed_junior):
            TeamMembership.objects.create(user=person, team=cls.mixed_team)

        cls.task = Task.objects.create(
            team=cls.team, created_by=cls.x,
            ciphertext=_b64(40, 0x01), nonce=_b64(24, 0x02),
            start_date=date(2026, 12, 1), end_date=date(2026, 12, 5),
            delegation_count=1,
        )
        cls.y_link = TaskAssignment.objects.create(
            task=cls.task, assigned_by=cls.x, assignee=cls.y,
            state=TaskAssignment.State.DELEGATED,
        )
        cls.z_link = TaskAssignment.objects.create(
            task=cls.task, assigned_by=cls.y, assignee=cls.z, parent=cls.y_link
        )
        for reader in (cls.x, cls.y, cls.z):
            TaskKey.objects.create(
                task=cls.task, user=reader,
                encrypted_key=_b64(48, 0x10), key_nonce=_b64(24, 0x11), wrapped_by=cls.x,
            )

    def set_rank(self, user, rank):
        User.objects.filter(pk=user.pk).update(rank=rank)
        user.rank = rank


class DelegateCandidatesEndpointTests(DelegationFixture):
    """`GET /api/users/canDelegate/?task_id=<id>`: activated standard users with rank > mine."""

    def get(self, user, task_id=None):
        self.client.force_authenticate(user)
        return self.client.get(
            '/api/users/canDelegate/', {'task_id': task_id or self.task.id}
        )

    def test_requires_authentication(self):
        res = self.client.get('/api/users/canDelegate/', {'task_id': self.task.id})
        self.assertEqual(res.status_code, 401)

    def test_admin_is_blocked(self):
        self.assertEqual(self.get(self.admin).status_code, 403)

    def usernames(self, user):
        res = self.get(user)
        self.assertEqual(res.status_code, 200, res.content)
        return [person['username'] for person in res.json()]

    def test_lists_only_strictly_higher_rank_number_activated_team_members_who_never_had_it(self):
        res = self.get(self.z)
        self.assertEqual(res.status_code, 200, res.content)
        # Excludes X/Y (had it), L (rank 1 < 2), O (rank 2 == 2), pending (unactivated),
        # and outsider (other team).
        self.assertEqual([p['username'] for p in res.json()], ['t', 'w'])
        self.assertEqual(
            res.json()[0],
            {
                'id': self.t.id,
                'username': 't',
                'image_url': '',
                'public_key': 't-public-key',
                'rank': 3,
                'role': 'user',
                'team': {'id': self.team.id, 'name': 'Group A'},
                'has_e2ee_keys': True,
            },
        )

    def test_strictly_higher_rank_number(self):
        self.set_rank(self.z, 1)
        self.assertEqual(self.usernames(self.z), ['o', 't', 'w'])
        self.set_rank(self.z, 2)
        self.assertEqual(self.usernames(self.z), ['t', 'w'])
        self.set_rank(self.z, 3)
        self.assertEqual(self.usernames(self.z), ['w'])
        self.set_rank(self.z, 5)
        self.assertEqual(self.usernames(self.z), [])

    def test_rank_must_be_at_least_1(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.filter(pk=self.z.pk).update(rank=0)

    def test_only_working_holders_can_delegate(self):
        self.assertEqual(self.get(self.y).status_code, 403)  # delegated it already
        self.assertEqual(self.get(self.x).status_code, 403)  # creator, not holding it
        self.assertEqual(self.get(self.outsider).status_code, 404)  # can't read it

    def test_none_after_three_delegations(self):
        Task.objects.filter(pk=self.task.pk).update(delegation_count=Task.MAX_DELEGATIONS)
        res = self.get(self.z)
        self.assertEqual(res.status_code, 403)
        self.assertIn('3 times', res.json()['detail'])

    def test_bad_task_id(self):
        self.client.force_authenticate(self.z)
        self.assertEqual(self.client.get('/api/users/canDelegate/').status_code, 400)
        self.assertEqual(self.get(self.z, task_id='abc').status_code, 400)
        self.assertEqual(self.get(self.z, task_id=999999).status_code, 404)


class TaskDelegateEndpointTests(DelegationFixture):
    """`POST /api/task/delegate/`: Z hands their place to strictly junior activated users."""

    def key_for(self, user, fill=0x20):
        return {'user': user.id, 'encrypted_key': _b64(48, fill), 'key_nonce': _b64(24, fill)}

    def delegate(self, user_ids=None, keys=None, user=None, team_id=None):
        self.client.force_authenticate(user or self.z)
        payload = {'task_id': self.task.id}
        if team_id is not None:
            payload['team_id'] = team_id
            if keys is None:
                members = User.objects.filter(team_memberships__team_id=team_id)
                keys = [self.key_for(m, 0x20 + i) for i, m in enumerate(members)]
            payload['keys'] = keys
        else:
            user_ids = user_ids if user_ids is not None else []
            payload['user_ids'] = user_ids
            if keys is None:
                keys = [
                    self.key_for(User.objects.get(pk=uid), 0x20 + i)
                    for i, uid in enumerate(user_ids)
                ]
            payload['keys'] = keys
        return self.client.post('/api/task/delegate/', payload, format='json')

    def test_requires_authentication(self):
        self.assertEqual(self.client.post('/api/task/delegate/', {}).status_code, 401)

    def test_admin_cannot_delegate(self):
        self.assertEqual(self.delegate([self.t.id], user=self.admin).status_code, 403)

    def test_branching_delegation(self):
        res = self.delegate([self.t.id, self.w.id])
        self.assertEqual(res.status_code, 200, res.content)

        self.task.refresh_from_db()
        self.z_link.refresh_from_db()
        self.assertEqual(self.task.delegation_count, 2)  # several people = one delegation
        self.assertEqual(self.z_link.state, TaskAssignment.State.DELEGATED)

        new_links = list(self.task.assignments.filter(parent=self.z_link).order_by('id'))
        self.assertEqual(
            [(l.assigned_by_id, l.assignee_id, l.state) for l in new_links],
            [(self.z.id, self.t.id, 'working'), (self.z.id, self.w.id, 'working')],
        )
        new_keys = TaskKey.objects.filter(task=self.task, user__in=[self.t, self.w])
        self.assertEqual(
            sorted((k.user_id, k.wrapped_by_id) for k in new_keys),
            sorted([(self.t.id, self.z.id), (self.w.id, self.z.id)]),
        )
        self.assertEqual(
            sorted(
                TaskLog.objects.filter(task=self.task, event=TaskLog.Event.DELEGATED)
                .values_list('actor', 'target_user')
            ),
            sorted([(self.z.id, self.t.id), (self.z.id, self.w.id)]),
        )
        self.assertEqual(
            sorted(Notification.objects.filter(task=self.task).values_list('user', 'type')),
            sorted([(self.t.id, 'assigned'), (self.w.id, 'assigned')]),
        )
        audit = AuditLog.objects.get(action=AuditLog.Action.TASK_DELEGATED)
        self.assertEqual(audit.actor, self.z)
        self.assertEqual(
            audit.details,
            {'task_id': self.task.id, 'assignee_ids': [self.t.id, self.w.id]},
        )

        # Z still reads it and sees the chain; T can read it now and can't delegate it back.
        self.assertEqual(len(res.json()['task']['assignments']), 4)
        self.client.force_authenticate(self.t)
        self.assertEqual(self.client.get(f'/api/tasks/{self.task.id}/').status_code, 200)
        self.assertEqual(self.delegate([self.z.id], user=self.t).status_code, 400)

    def test_only_working_holders_can_delegate(self):
        self.assertEqual(self.delegate([self.t.id], user=self.y).status_code, 403)
        self.assertEqual(self.delegate([self.t.id], user=self.x).status_code, 403)
        self.assertEqual(self.delegate([self.t.id], user=self.outsider).status_code, 404)

    def test_strict_rank_and_activation_rules_enforced(self):
        # X/Y had it, L is senior (rank 1 < 2), O is same rank (rank 2 == 2),
        # pending has no E2EE keys, admin is not a standard user, outsider is in another team.
        for user in (self.x, self.y, self.l, self.o, self.pending, self.admin, self.outsider):
            self.assertEqual(self.delegate([user.id]).status_code, 400, user.username)
        self.assertEqual(TaskAssignment.objects.filter(task=self.task).count(), 2)

    def test_team_delegation_validates_every_member_rank_and_activation(self):
        # Mixed team has a rank-2 member (not strictly > Z's rank 2) -> rejected.
        res_mixed = self.delegate(team_id=self.mixed_team.id)
        self.assertEqual(res_mixed.status_code, 400)

        # Other team has rank 4 & 5 activated standard users -> allowed!
        res_ok = self.delegate(team_id=self.other_team.id)
        self.assertEqual(res_ok.status_code, 200, res_ok.content)
        links = list(self.task.assignments.filter(parent=self.z_link))
        self.assertEqual({l.assignee_id for l in links}, {self.outsider.id, self.outsider2.id})
        self.assertTrue(all(l.via_team_id == self.other_team.id for l in links))

    def test_creator_holding_it_delegates_from_the_root(self):
        task = Task.objects.create(
            team=self.team, created_by=self.x, ciphertext=_b64(40, 1), nonce=_b64(24, 2),
            start_date=date(2026, 12, 1), end_date=date(2026, 12, 1),
        )
        root = TaskAssignment.objects.create(task=task, assigned_by=None, assignee=self.x)
        TaskKey.objects.create(
            task=task, user=self.x,
            encrypted_key=_b64(48, 3), key_nonce=_b64(24, 4), wrapped_by=self.x,
        )
        self.client.force_authenticate(self.x)
        res = self.client.post(
            '/api/task/delegate/',
            {'task_id': task.id, 'user_ids': [self.t.id], 'keys': [self.key_for(self.t)]},
            format='json',
        )
        self.assertEqual(res.status_code, 200, res.content)
        root.refresh_from_db()
        self.assertEqual(root.state, TaskAssignment.State.DELEGATED)
        link = TaskAssignment.objects.get(task=task, assignee=self.t)
        self.assertEqual((link.assigned_by, link.parent), (self.x, root))

    def test_validation(self):
        self.assertEqual(self.delegate([]).status_code, 400)
        self.assertEqual(
            self.delegate([self.t.id, self.t.id], [self.key_for(self.t)]).status_code, 400
        )
        self.assertEqual(self.delegate([self.t.id], [self.key_for(self.w)]).status_code, 400)
        self.assertEqual(self.delegate([self.t.id], []).status_code, 400)
        bad_key = {'user': self.t.id, 'encrypted_key': 'short', 'key_nonce': _b64(24, 1)}
        self.assertEqual(self.delegate([self.t.id], [bad_key]).status_code, 400)

    def test_at_most_three_delegations(self):
        Task.objects.filter(pk=self.task.pk).update(delegation_count=Task.MAX_DELEGATIONS)
        self.assertEqual(self.delegate([self.t.id]).status_code, 403)

    def test_group_slot_passes_to_one_person(self):
        TaskAssignment.objects.filter(pk=self.z_link.pk).update(via_team=self.team)
        self.assertEqual(self.delegate([self.t.id, self.w.id]).status_code, 400)
        res = self.delegate([self.t.id])
        self.assertEqual(res.status_code, 200, res.content)
        link = TaskAssignment.objects.get(task=self.task, assignee=self.t)
        self.assertEqual(link.via_team, self.team)
