from django.contrib.auth import get_user_model
from rest_framework import serializers

from accounts.models import User as AccountsUser
from accounts.validators import (
    validate_task_ciphertext,
    validate_task_nonce,
    validate_wrapped_task_key,
    validate_wrapped_task_key_nonce,
)

from .models import Notification, Task, TaskAssignment, Team, TeamMembership

User = get_user_model()


class TeamMemberSerializer(serializers.ModelSerializer):
    """
    One member of a team. Includes `public_key` so the app can lock a task key
    for them (E2EE) without another request.
    """

    id = serializers.IntegerField(source='user.id')
    username = serializers.CharField(source='user.username')
    email = serializers.EmailField(source='user.email')
    public_key = serializers.CharField(source='user.public_key', allow_null=True)
    rank = serializers.IntegerField(source='user.rank')
    user_role = serializers.CharField(source='user.role')
    has_e2ee_keys = serializers.BooleanField(source='user.has_e2ee_keys')
    # `role` is the number (1 = owner, highest); `role_label` is what to show.
    role_label = serializers.CharField(source='get_role_display')

    class Meta:
        model = TeamMembership
        fields = (
            'id',
            'username',
            'email',
            'public_key',
            'rank',
            'user_role',
            'has_e2ee_keys',
            'role',
            'role_label',
            'joined_at',
        )
        read_only_fields = fields


class TeamSerializer(serializers.ModelSerializer):
    """A team with its members, oldest member first."""

    created_by = serializers.IntegerField(source='created_by_id', read_only=True)
    members = TeamMemberSerializer(source='memberships', many=True, read_only=True)

    class Meta:
        model = Team
        fields = ('id', 'name', 'created_by', 'created_at', 'members')
        read_only_fields = ('id', 'created_by', 'created_at', 'members')


class TeamCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Team name cannot be empty.')
        return cleaned


class TeamMemberAddSerializer(serializers.Serializer):
    """
    Who to add: exactly one of `email` or `username`, and their `role` number,
    2 (team lead) to 6 (member 4), default 3 (member 1). Owners can't be added.
    """

    email = serializers.EmailField(required=False)
    username = serializers.CharField(required=False, max_length=150)
    role = serializers.ChoiceField(
        choices=[r for r in TeamMembership.Role if r != TeamMembership.Role.OWNER],
        default=TeamMembership.Role.MEMBER_1,
    )

    def validate(self, attrs):
        email = attrs.get('email')
        username = (attrs.get('username') or '').strip()
        if bool(email) == bool(username):
            raise serializers.ValidationError('Send exactly one of "email" or "username".')

        lookup = {'email__iexact': email} if email else {'username': username}
        # Only active human accounts can be team members.
        user = User.objects.filter(is_active=True, is_agent=False, **lookup).first()
        if user is None:
            raise serializers.ValidationError({'detail': 'No user with that email or username.'})
        attrs['user'] = user
        return attrs


class TaskUserSerializer(serializers.ModelSerializer):
    """Someone a task refers to (owner, assignee, key wrapper, or delegate candidate)."""

    team = serializers.SerializerMethodField()
    has_e2ee_keys = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'image_url',
            'public_key',
            'rank',
            'role',
            'team',
            'has_e2ee_keys',
        )
        read_only_fields = fields

    def get_team(self, user) -> dict | None:
        prefetched = getattr(user, 'prefetched_team_memberships', None)
        if prefetched is not None:
            membership = prefetched[0] if prefetched else None
            team = membership.team if membership else None
        else:
            team = Team.of_user(user)
        return {'id': team.id, 'name': team.name} if team else None


class TaskAssignmentSerializer(serializers.ModelSerializer):
    """One link of the delegation chain. `assigned_by` is null on the creator's own root."""

    task = serializers.IntegerField(source='task_id')
    assigned_by = serializers.IntegerField(source='assigned_by_id', allow_null=True)
    assignee = serializers.IntegerField(source='assignee_id')
    via_team = serializers.IntegerField(source='via_team_id', allow_null=True)
    parent = serializers.IntegerField(source='parent_id', allow_null=True)

    class Meta:
        model = TaskAssignment
        fields = (
            'id', 'task', 'assigned_by', 'assignee', 'via_team', 'parent',
            'state', 'created_at', 'updated_at',
        )
        read_only_fields = fields


class EncryptedTaskSerializer(serializers.ModelSerializer):
    """
    A task as stored: title and description only as `ciphertext` + `nonce`.

    `task_key` is the reader's own locked copy of the task key, the only one they
    can open: the view prefetches the task's keys for the reader as `my_keys`.
    """

    team = serializers.IntegerField(source='team_id')
    team_name = serializers.CharField(source='team.name')
    created_by = serializers.IntegerField(source='created_by_id')
    completed_by = serializers.IntegerField(source='completed_by_id', allow_null=True)
    task_key = serializers.SerializerMethodField()
    assignments = TaskAssignmentSerializer(many=True)

    class Meta:
        model = Task
        fields = (
            'id', 'team', 'team_name', 'created_by', 'ciphertext', 'nonce',
            'start_date', 'end_date', 'priority', 'status',
            'delegation_count', 'completed_by', 'completed_at',
            'created_at', 'updated_at', 'task_key', 'assignments',
        )
        read_only_fields = fields

    def get_task_key(self, task):
        key = next(iter(task.my_keys), None)
        if key is None:
            return None
        return {
            'encrypted_key': key.encrypted_key,
            'key_nonce': key.key_nonce,
            'wrapped_by': key.wrapped_by_id,
            'wrapped_by_public_key': key.wrapped_by.public_key,
        }


class TaskKeyWriteSerializer(serializers.Serializer):
    """The task key, locked for one reader (`crypto_box`) by whoever sends it."""

    user = serializers.IntegerField()
    encrypted_key = serializers.CharField(trim_whitespace=False)
    key_nonce = serializers.CharField(trim_whitespace=False)

    def validate_encrypted_key(self, value: str) -> str:
        return validate_wrapped_task_key(value)

    def validate_key_nonce(self, value: str) -> str:
        return validate_wrapped_task_key_nonce(value)


class TaskCreateSerializer(serializers.Serializer):
    """
    `POST /tasks/`. Title and description arrive only encrypted. `keys` must hold
    exactly one locked task key per reader: the creator plus every assignee.
    The task goes to the creator's team (`Team.of_user`); it isn't sent.

    Expects `context['user']`, the creator.
    """

    ciphertext = serializers.CharField(trim_whitespace=False)
    nonce = serializers.CharField(trim_whitespace=False)
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    priority = serializers.ChoiceField(choices=Task.Priority.choices, default=Task.Priority.MEDIUM)
    status = serializers.ChoiceField(choices=Task.Status.choices, default=Task.Status.TODO)
    assignees = serializers.ListField(
        child=serializers.IntegerField(), required=False, default=list, max_length=50
    )
    keys = TaskKeyWriteSerializer(many=True)

    def validate_ciphertext(self, value: str) -> str:
        return validate_task_ciphertext(value)

    def validate_nonce(self, value: str) -> str:
        return validate_task_nonce(value)

    def validate(self, attrs):
        creator = self.context['user']
        team = Team.of_user(creator)
        if team is None:
            raise serializers.ValidationError({'team': "You aren't in a team yet."})
        attrs['team'] = team

        if attrs['end_date'] < attrs['start_date']:
            raise serializers.ValidationError({'end_date': "Can't be before start_date."})

        assignee_ids = attrs['assignees']
        if len(set(assignee_ids)) != len(assignee_ids):
            raise serializers.ValidationError({'assignees': 'Each person can be listed once.'})
        if creator.id in assignee_ids:
            raise serializers.ValidationError({'assignees': "You can't assign a task to yourself."})
        # Like delegating: team members ranked the same as the creator or lower.
        my_role = TeamMembership.role_of(creator, team.id)
        assignees = list(
            User.objects.filter(
                id__in=assignee_ids,
                team_memberships__team=team,
                team_memberships__role__gte=my_role,
                is_active=True,
                is_agent=False,
                role=AccountsUser.Role.USER,
                must_change_password=False,
                public_key__isnull=False,
            )
        )
        if len(assignees) != len(assignee_ids):
            raise serializers.ValidationError(
                {
                    'assignees': (
                        'Everyone assigned must be an active, activated standard user in your '
                        'team with E2EE keys, ranked the same as you or lower.'
                    )
                }
            )

        # Exactly one key per reader, and nobody else gets one.
        readers = {creator.id, *assignee_ids}
        key_users = [key['user'] for key in attrs['keys']]
        if len(set(key_users)) != len(key_users) or set(key_users) != readers:
            raise serializers.ValidationError(
                {'keys': 'Send exactly one key for you and one for each assignee.'}
            )

        attrs['assignees'] = sorted(assignees, key=lambda user: assignee_ids.index(user.id))
        return attrs


class TaskUpdateSerializer(serializers.Serializer):
    """
    `PATCH /tasks/<id>/`: any of these, at least one. New title/description come
    only as a fresh `ciphertext` + `nonce` pair, encrypted with the same task key.

    Expects `context['task']`, to check dates against the values not being changed.
    """

    ciphertext = serializers.CharField(required=False, trim_whitespace=False)
    nonce = serializers.CharField(required=False, trim_whitespace=False)
    start_date = serializers.DateField(required=False)
    end_date = serializers.DateField(required=False)
    priority = serializers.ChoiceField(choices=Task.Priority.choices, required=False)
    status = serializers.ChoiceField(choices=Task.Status.choices, required=False)

    def validate_ciphertext(self, value: str) -> str:
        return validate_task_ciphertext(value)

    def validate_nonce(self, value: str) -> str:
        return validate_task_nonce(value)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError('Nothing to change.')
        if ('ciphertext' in attrs) != ('nonce' in attrs):
            raise serializers.ValidationError(
                {'nonce': 'Send ciphertext and nonce together.'}
            )
        task = self.context['task']
        start = attrs.get('start_date', task.start_date)
        end = attrs.get('end_date', task.end_date)
        if end < start:
            raise serializers.ValidationError({'end_date': "Can't be before start_date."})
        return attrs


class TaskDelegateSerializer(serializers.Serializer):
    """
    `POST /task/delegate/`: hand my place on a task to one or more people (or a team).
    `keys` holds the task key locked by me for each target, exactly one each.
    Rank & activation rules are enforced by the view (see `DelegateCandidatesView`).
    """

    task_id = serializers.IntegerField()
    user_ids = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        default=list,
        max_length=50,
    )
    team_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    keys = TaskKeyWriteSerializer(many=True)

    def validate(self, attrs):
        user_ids = attrs['user_ids']
        team_id = attrs['team_id']
        if not user_ids and team_id is None:
            raise serializers.ValidationError(
                {'user_ids': 'Select at least one person or a team to delegate to.'}
            )
        if user_ids and team_id is not None:
            raise serializers.ValidationError(
                {'team_id': 'Send either user_ids or team_id, not both.'}
            )
        if len(set(user_ids)) != len(user_ids):
            raise serializers.ValidationError({'user_ids': 'Each person can be listed once.'})

        key_users = [key['user'] for key in attrs['keys']]
        if len(set(key_users)) != len(key_users):
            raise serializers.ValidationError({'keys': 'Duplicate user in keys.'})
        if user_ids and set(key_users) != set(user_ids):
            raise serializers.ValidationError(
                {'keys': 'Send exactly one key for each person you delegate to.'}
            )
        return attrs


class DeviceTokenSerializer(serializers.Serializer):
    """`POST /devices/` and `POST /devices/unregister/`: the phone's FCM token."""

    token = serializers.CharField(min_length=20, max_length=512)


class NotificationActorSerializer(serializers.ModelSerializer):
    """Who caused a notification: enough for a name and an avatar."""

    class Meta:
        model = User
        fields = ('id', 'username', 'image_url')
        read_only_fields = fields


class NotificationSerializer(serializers.ModelSerializer):
    """
    One of my notifications. Holds no task content (it's end-to-end encrypted): the app
    finds the task by id and shows its decrypted title.
    """

    task = serializers.IntegerField(source='task_id')
    actor = NotificationActorSerializer(allow_null=True)

    class Meta:
        model = Notification
        fields = ('id', 'type', 'task', 'actor', 'is_read', 'created_at')
        read_only_fields = fields
