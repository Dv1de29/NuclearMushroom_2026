"""
`python manage.py seed_demo`: load demo users, teams and tasks.

The data comes from api/seed/demo_seed.json, made by generate_demo_seed.mjs
with the app's own crypto. Task titles and descriptions are end-to-end
encrypted in that file, so this command never sees them: log in from the app
(any demo user, password DemoPass123!) to read them.

Safe to run more than once: if the demo users already exist it does nothing.
To start over, delete the database file and run `migrate` again.
"""

import json
from datetime import timedelta
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.audit import log_audit_event
from accounts.models import AuditLog
from api.models import (
    Notification,
    Task,
    TaskAssignment,
    TaskKey,
    TaskLog,
    Team,
    TeamMembership,
)

SEED_FILE = Path(__file__).resolve().parents[2] / 'seed' / 'demo_seed.json'
DEMO_PASSWORD = 'DemoPass123!'


class Command(BaseCommand):
    help = 'Load demo users, teams and end-to-end encrypted tasks.'

    def handle(self, *args, **options):
        try:
            seed = json.loads(SEED_FILE.read_text(encoding='utf-8'))
        except FileNotFoundError as exc:
            raise CommandError(f'Seed file not found: {SEED_FILE}') from exc

        User = get_user_model()
        emails = [user['email'] for user in seed['users']]
        if User.objects.filter(email__in=emails).exists():
            self.stdout.write('Demo data is already loaded. Nothing to do.')
            return

        with transaction.atomic():
            users = self._load_users(User, seed['users'])
            teams = self._load_teams(seed['teams'], users)
            for task in seed['tasks']:
                self._load_task(task, users, teams)

        self.stdout.write(self.style.SUCCESS(
            f"Loaded {len(users)} users, {len(teams)} teams and {len(seed['tasks'])} tasks."
        ))
        self.stdout.write(f'Log in as any of: {", ".join(emails)}')
        self.stdout.write(f'Password: {DEMO_PASSWORD}')

    def _load_users(self, User, records):
        users = {}
        for idx, record in enumerate(records, start=1):
            # Same as registering from the app: Django stores an Argon2 hash
            # of auth_secret, never the password itself.
            user = User.objects.create_user(
                email=record['email'],
                username=record['username'],
                password=record['auth_secret'],
                role=User.Role.USER,
                rank=idx,
                must_change_password=False,
                public_key=record['public_key'],
                encrypted_private_key=record['encrypted_private_key'],
                private_key_nonce=record['private_key_nonce'],
            )
            log_audit_event(
                action=AuditLog.Action.USER_PROVISIONED,
                actor=user,
                details={'email': user.email, 'role': user.role, 'rank': user.rank, 'source': 'seed_demo'},
            )
            log_audit_event(
                action=AuditLog.Action.KEY_SET,
                actor=user,
                details={'key_algorithm': 'x25519', 'source': 'seed_demo'},
            )
            users[record['username']] = user
        return users

    def _load_teams(self, records, users):
        teams = {}
        for record in records:
            owner = users[record['owner']]
            team = Team.objects.create(name=record['name'], created_by=owner)
            log_audit_event(
                action=AuditLog.Action.TEAM_CREATED, actor=owner, details={'team_id': team.id}
            )
            if not TeamMembership.objects.filter(user=owner).exists():
                TeamMembership.objects.create(team=team, user=owner, role=TeamMembership.Role.OWNER)
            for username in record['members']:
                member = users[username]
                if not TeamMembership.objects.filter(user=member).exists():
                    TeamMembership.objects.create(team=team, user=member)
                    log_audit_event(
                        action=AuditLog.Action.TEAM_MEMBER_ADDED,
                        actor=owner,
                        details={'team_id': team.id, 'member_id': member.id},
                    )
            teams[record['name']] = team
        return teams

    def _load_task(self, record, users, teams):
        today = timezone.localdate()
        completed_by = users.get(record['completed_by']) if record['completed_by'] else None
        task = Task.objects.create(
            team=teams[record['team']],
            created_by=users[record['created_by']],
            ciphertext=record['ciphertext'],
            nonce=record['nonce'],
            start_date=today + timedelta(days=record['start_offset_days']),
            end_date=today + timedelta(days=record['end_offset_days']),
            priority=record['priority'],
            status=record['status'],
            delegation_count=record['delegation_count'],
            completed_by=completed_by,
            completed_at=timezone.now() if completed_by else None,
        )
        TaskKey.objects.bulk_create(
            TaskKey(
                task=task,
                user=users[key['user']],
                wrapped_by=users[key['wrapped_by']],
                encrypted_key=key['encrypted_key'],
                key_nonce=key['key_nonce'],
            )
            for key in record['keys']
        )

        # Rows point at earlier rows (`parent` is an index into the list).
        rows = []
        for item in record['assignments']:
            rows.append(TaskAssignment.objects.create(
                task=task,
                assigned_by=users[item['assigned_by']] if item['assigned_by'] else None,
                assignee=users[item['assignee']],
                parent=rows[item['parent']] if item['parent'] is not None else None,
                via_team=teams[item['via_team']] if item['via_team'] else None,
                state=item['state'],
            ))

        for item in record['logs']:
            details = dict(item['details'])
            if 'via_team' in details:
                details['via_team'] = teams[details['via_team']].id
            TaskLog.objects.create(
                task=task,
                actor=users[item['actor']],
                event=item['event'],
                target_user=users[item['target_user']] if item['target_user'] else None,
                details=details,
            )

        Notification.objects.bulk_create(
            Notification(
                task=task,
                user=users[item['user']],
                type=item['type'],
                actor=users[item['actor']],
                is_read=item['is_read'],
            )
            for item in record['notifications']
        )
