"""
Task-side database models: teams, tasks, delegation, E2EE keys,
notifications and the per-task activity log.

Users and the server AuditLog live in the `accounts` app.

Encryption boundary: the server never sees task titles, descriptions or
task keys. Those columns hold Standard Base64 written by the phone. Team,
dates, priority and status stay plaintext so the server can sort
and filter by them.
"""

from django.conf import settings
from django.db import models
from django.db.models import F, Q

User = settings.AUTH_USER_MODEL


class Team(models.Model):
    """A group of users that tasks belong to (shown as "group" in the app)."""

    name = models.CharField(max_length=100)
    created_by = models.ForeignKey(
        User, on_delete=models.PROTECT, related_name='created_teams'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    members = models.ManyToManyField(
        User, through='TeamMembership', related_name='teams'
    )

    def __str__(self):
        return self.name

    @classmethod
    def of_user(cls, user) -> 'Team | None':
        """The user's team: the one they joined first, or None if they're in none."""
        membership = (
            TeamMembership.objects.filter(user=user)
            .select_related('team')
            .order_by('joined_at', 'id')
            .first()
        )
        return membership.team if membership else None


class TeamMembership(models.Model):
    """Links users and teams (many-to-many) and stores the member's role."""

    class Role(models.IntegerChoices):
        """
        Stored as a number: 1 is the highest priority, 6 the lowest. You can delegate
        to anyone whose number is the same as yours or bigger. The labels are what the
        app shows.
        """

        OWNER = 1, 'Owner'
        TEAM_LEAD = 2, 'Team lead'
        MEMBER_1 = 3, 'Member 1'
        MEMBER_2 = 4, 'Member 2'
        MEMBER_3 = 5, 'Member 3'
        MEMBER_4 = 6, 'Member 4'

    @classmethod
    def role_of(cls, user, team_id: int) -> int | None:
        """The user's role number in this team, or None if they aren't in it."""
        return (
            cls.objects.filter(user=user, team_id=team_id).values_list('role', flat=True).first()
        )

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='team_memberships'
    )
    team = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name='memberships'
    )
    role = models.PositiveSmallIntegerField(choices=Role.choices, default=Role.MEMBER_1)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['user'], name='unique_user_single_team'),
            models.UniqueConstraint(fields=['user', 'team'], name='unique_team_member'),
            models.CheckConstraint(
                condition=Q(role__gte=1) & Q(role__lte=6), name='team_role_1_to_6'
            ),
        ]

    def __str__(self):
        return f'{self.user} in {self.team} ({self.get_role_display()})'


class Task(models.Model):
    """
    A task. Title and description are encrypted together on the phone with
    the task's own random key (XChaCha20-Poly1305), so only `ciphertext`
    and `nonce` reach the server.

    Choice values match the mobile app's types exactly (src/types/task.ts).
    """

    MAX_DELEGATIONS = 3

    class Priority(models.TextChoices):
        LOW = 'low', 'Low'
        MEDIUM = 'medium', 'Medium'
        HIGH = 'high', 'High'

    class Status(models.TextChoices):
        TODO = 'todo', 'To do'
        IN_PROGRESS = 'in-progress', 'In progress'
        IN_REVIEW = 'in-review', 'In review'
        DONE = 'done', 'Done'

    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name='tasks')
    created_by = models.ForeignKey(
        User, on_delete=models.PROTECT, related_name='created_tasks'
    )

    # Base64 of JSON {"title", "description"} encrypted with the task key;
    # the 16-byte Poly1305 tag is appended.
    ciphertext = models.TextField()
    # Base64 of a fresh random 24-byte nonce, new on every save.
    nonce = models.CharField(max_length=32)

    start_date = models.DateField()
    end_date = models.DateField(help_text='Last day of the task, also its deadline.')
    priority = models.CharField(
        max_length=10, choices=Priority.choices, default=Priority.MEDIUM
    )
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.TODO)

    # Delegations made so far, for the whole task. A hand-off to a group
    # counts as one. Increment with F() inside a transaction so two
    # simultaneous delegations can't both pass the limit.
    delegation_count = models.PositiveSmallIntegerField(default=0)

    completed_by = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='completed_tasks',
    )
    completed_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['end_date', 'id']
        constraints = [
            models.CheckConstraint(
                condition=Q(delegation_count__lte=3), name='task_max_3_delegations'
            ),
            models.CheckConstraint(
                condition=Q(end_date__gte=F('start_date')),
                name='task_end_not_before_start',
            ),
        ]
        indexes = [
            models.Index(fields=['team', 'status']),
            models.Index(fields=['end_date']),
        ]

    def __str__(self):
        # Never print content: the server only has ciphertext anyway.
        return f'Task {self.pk} ({self.status})'


class TaskAssignment(models.Model):
    """
    One person holding a task. Every delegation adds rows, linked by
    `parent`, which together form the chain drawn above the task card.

    States: `working` while you hold it (from the moment you get it), `delegated`
    once you've handed it on. Only someone `working` on it can delegate it.

    The root of a chain: a task created without assignees is held by its creator, as a
    row with no `assigned_by` and no `parent`. A task created with assignees starts
    with one row per assignee instead.

    Rules (enforced in the delegate endpoint, inside one transaction):
    - Delegating hands off your place: your row becomes `delegated` and the
      new row's `parent` is yours.
    - At most Task.MAX_DELEGATIONS per task (Task.delegation_count).
    - Nobody receives the same task twice (unique task + assignee, below).
    - To a group: one row per member, with `via_team` set. A member can
      only hand off to one person, who takes their slot (same `via_team`),
      so a group never grows.
    """

    class State(models.TextChoices):
        WORKING = 'working', 'Working'
        DELEGATED = 'delegated', 'Delegated'

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='assignments')
    # Empty only on the creator's own root row (see above).
    assigned_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.PROTECT, related_name='assignments_given'
    )
    assignee = models.ForeignKey(
        User, on_delete=models.PROTECT, related_name='assignments_received'
    )
    via_team = models.ForeignKey(
        Team,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='group_assignments',
        help_text='Set when this row holds a slot in a group hand-off.',
    )
    parent = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name='children',
        help_text='The assignment this one was delegated from.',
    )
    state = models.CharField(max_length=10, choices=State.choices, default=State.WORKING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['created_at', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['task', 'assignee'], name='unique_assignee_per_task'
            ),
            models.CheckConstraint(
                condition=~Q(assignee=F('assigned_by')), name='no_self_assignment'
            ),
            models.CheckConstraint(
                condition=Q(assigned_by__isnull=False) | Q(parent__isnull=True),
                name='only_root_rows_have_no_assigner',
            ),
        ]

    def __str__(self):
        return f'Task {self.task_id}: {self.assigned_by_id} -> {self.assignee_id} ({self.state})'


class TaskKey(models.Model):
    """
    The task's 256-bit key, locked for one reader with crypto_box
    (X25519 + XSalsa20-Poly1305): the locker's private key + the reader's
    public key. The reader opens it with their private key + the public key
    of `wrapped_by`.
    """

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='keys')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='task_keys')
    # Base64 of 48 bytes: the 32-byte task key + 16-byte Poly1305 tag.
    encrypted_key = models.CharField(max_length=64)
    # Base64 of a random 24-byte nonce.
    key_nonce = models.CharField(max_length=32)
    # Who locked it. If that user is gone the key can't be opened anyway.
    wrapped_by = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name='keys_wrapped'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['task', 'user'], name='unique_key_per_reader'),
        ]

    def __str__(self):
        return f'Key for task {self.task_id}, user {self.user_id}'


class Notification(models.Model):
    """
    An in-app notification. Never store task content here: the app looks up
    the task and decrypts the title itself.
    """

    class Type(models.TextChoices):
        ASSIGNED = 'assigned', 'Assigned'
        REVIEW_REQUESTED = 'review-requested', 'Review requested'
        COMPLETED = 'completed', 'Completed'

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='notifications')
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='notifications')
    type = models.CharField(max_length=20, choices=Type.choices)
    # Who caused it (e.g. who completed the task); empty if that user is gone.
    actor = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='notifications_caused',
    )
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [models.Index(fields=['user', 'is_read'])]

    def __str__(self):
        return f'{self.type} for user {self.user_id}, task {self.task_id}'


class TaskLog(models.Model):
    """
    What happened to a task, in order (feeds the task timeline). Account and
    security events go to accounts.AuditLog instead. `details` must never
    hold task content.
    """

    class Event(models.TextChoices):
        CREATED = 'created', 'Created'
        UPDATED = 'updated', 'Updated'
        ASSIGNED = 'assigned', 'Assigned'
        DELEGATED = 'delegated', 'Delegated'
        STARTED = 'started', 'Started'
        REVIEW_REQUESTED = 'review-requested', 'Review requested'
        COMPLETED = 'completed', 'Completed'

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='logs')
    actor = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='task_log_entries',
    )
    event = models.CharField(max_length=20, choices=Event.choices)
    target_user = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='task_log_mentions',
    )
    details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f'Task {self.task_id}: {self.event}'


class DeviceToken(models.Model):
    """
    A phone's Firebase Cloud Messaging token, so the server can push to it while the app
    is closed. One row per phone: signing in as someone else on it moves the row over.
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='device_tokens')
    token = models.CharField(max_length=512, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Device {self.pk} of user {self.user_id}'
