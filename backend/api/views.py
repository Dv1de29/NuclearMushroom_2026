from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from django.db.models import F, Prefetch
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
)
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.audit import log_audit_event
from accounts.models import AuditLog, User as AccountsUser
from accounts.permissions import IsActivatedUser, IsAdminRole, IsStandardUser

from . import push, realtime
from .models import (
    DeviceToken,
    Notification,
    Task,
    TaskAssignment,
    TaskKey,
    TaskLog,
    Team,
    TeamMembership,
)
from .serializers import (
    DeviceTokenSerializer,
    EncryptedTaskSerializer,
    NotificationSerializer,
    TaskCreateSerializer,
    TaskDelegateSerializer,
    TaskUpdateSerializer,
    TaskUserSerializer,
    TeamCreateSerializer,
    TeamMemberAddSerializer,
    TeamSerializer,
)

User = get_user_model()


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    """Return HTTP 200 ok for container and client liveness probes."""
    return Response({'status': 'ok'})


def _teams_with_members():
    """Return a Team queryset with members prefetched in join order."""
    return Team.objects.prefetch_related(
        Prefetch(
            'memberships',
            queryset=TeamMembership.objects.select_related('user').order_by('joined_at', 'id'),
        )
    )


def _get_accessible_team(user, team_id: int) -> Team:
    """Admins can access any team; standard users only their own team (404 otherwise)."""
    qs = _teams_with_members()
    if user.role != AccountsUser.Role.ADMIN:
        qs = qs.filter(members=user)
    return get_object_or_404(qs, pk=team_id)


class TeamListCreateView(APIView):
    """
    `GET /teams/`: Admins see all teams; standard users see their own team.
    `POST /teams/` `{ "name" }`: Admin-only team creation (does not add Admin to membership).
    """

    def get_permissions(self):
        """Require Admin role for team creation and any activated user for listing teams."""
        if self.request.method == 'POST':
            return [IsAdminRole()]
        return [IsActivatedUser()]

    def get(self, request):
        """List all teams for Admins, or only the caller's own team for Standard Users."""
        qs = _teams_with_members()
        if request.user.role != AccountsUser.Role.ADMIN:
            qs = qs.filter(members=request.user)
        teams = qs.order_by('name', 'id')
        return Response(TeamSerializer(teams, many=True).data)

    def post(self, request):
        """Create a new team (Admin-only) without adding the Admin as a team member."""
        serializer = TeamCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            team = Team.objects.create(
                name=serializer.validated_data['name'], created_by=request.user
            )
            log_audit_event(
                action=AuditLog.Action.TEAM_CREATED,
                request=request,
                actor=request.user,
                details={'team_id': team.id},
            )

        return Response(
            TeamSerializer(_teams_with_members().get(pk=team.id)).data,
            status=status.HTTP_201_CREATED,
        )


class TeamDetailView(APIView):
    """`GET /teams/<id>/`: team detail (any team for Admin, own team for User)."""

    permission_classes = (IsActivatedUser,)

    def get(self, request, team_id: int):
        """Return details and members of a single team accessible to the caller."""
        return Response(TeamSerializer(_get_accessible_team(request.user, team_id)).data)


class TeamMemberAddView(APIView):
    """
    `POST /teams/<id>/members/` `{ "email" }` or `{ "username" }`:
    Admin-only membership mutation. Enforces single-team membership per user.
    """

    permission_classes = (IsAdminRole,)

    def post(self, request, team_id: int):
        """Add a human user to a team (Admin-only) while enforcing single-team membership."""
        team = get_object_or_404(_teams_with_members(), pk=team_id)
        serializer = TeamMemberAddSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_member = serializer.validated_data['user']
        role = serializer.validated_data['role']

        with transaction.atomic():
            existing = TeamMembership.objects.filter(user=new_member).first()
            if existing is not None:
                if existing.team_id == team.id:
                    raise ValidationError({'detail': 'That user is already in this team.'})
                raise ValidationError(
                    {'detail': 'That user already belongs to another team. Reassign them via admin user management.'}
                )
            TeamMembership.objects.create(user=new_member, team=team, role=role)
            log_audit_event(
                action=AuditLog.Action.TEAM_MEMBER_ADDED,
                request=request,
                actor=request.user,
                details={'team_id': team.id, 'member_id': new_member.id, 'role': role},
            )

        return Response(
            TeamSerializer(_teams_with_members().get(pk=team.id)).data,
            status=status.HTTP_201_CREATED,
        )


def _readable_tasks(user):
    """
    The tasks `user` can read: those with a task key locked for them. Without a
    key a task can't be decrypted, so it isn't sent at all.
    """
    return (
        Task.objects.filter(keys__user=user)
        .select_related('team')
        .prefetch_related(
            Prefetch(
                'keys',
                queryset=TaskKey.objects.filter(user=user).select_related('wrapped_by'),
                to_attr='my_keys',
            ),
            Prefetch('assignments', queryset=TaskAssignment.objects.order_by('created_at', 'id')),
        )
    )


def _task_users(tasks) -> list:
    """Everyone the tasks refer to, once each, so the app can show names."""
    ids = set()
    for task in tasks:
        ids.update({task.created_by_id, task.completed_by_id})
        ids.update(key.wrapped_by_id for key in task.my_keys)
        for assignment in task.assignments.all():
            ids.update({assignment.assigned_by_id, assignment.assignee_id})
    ids.discard(None)
    if not ids:
        return []
    users = (
        User.objects.filter(id__in=ids)
        .prefetch_related(
            Prefetch(
                'team_memberships',
                queryset=TeamMembership.objects.select_related('team'),
                to_attr='prefetched_team_memberships',
            )
        )
        .order_by('id')
    )
    return TaskUserSerializer(users, many=True).data


class TaskListView(APIView):
    """
    `GET /tasks/`: every task I can read, soonest end date first, as ciphertext.
    `{ "tasks": [...], "users": [...] }`; `users` holds everyone the tasks refer to.

    `POST /tasks/`: create a task (see `TaskCreateSerializer`). Answers like
    `GET /tasks/<id>/`, with `201`.
    """

    permission_classes = (IsStandardUser,)

    def get(self, request):
        """List all encrypted tasks for which the authenticated Standard User holds a TaskKey."""
        tasks = list(_readable_tasks(request.user))
        return Response(
            {
                'tasks': EncryptedTaskSerializer(tasks, many=True).data,
                'users': _task_users(tasks),
            }
        )

    def post(self, request):
        """Create an E2EE task, store per-reader wrapped TaskKeys, and notify assignees."""
        serializer = TaskCreateSerializer(data=request.data, context={'user': request.user})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        creator = request.user
        is_done = data['status'] == Task.Status.DONE

        with transaction.atomic():
            task = Task.objects.create(
                team=data['team'],
                created_by=creator,
                ciphertext=data['ciphertext'],
                nonce=data['nonce'],
                start_date=data['start_date'],
                end_date=data['end_date'],
                priority=data['priority'],
                status=data['status'],
                completed_by=creator if is_done else None,
                completed_at=timezone.now() if is_done else None,
            )
            TaskKey.objects.bulk_create(
                TaskKey(
                    task=task,
                    user_id=key['user'],
                    encrypted_key=key['encrypted_key'],
                    key_nonce=key['key_nonce'],
                    wrapped_by=creator,
                )
                for key in data['keys']
            )
            TaskLog.objects.create(task=task, actor=creator, event=TaskLog.Event.CREATED)
            if not data['assignees']:
                # Kept for themselves: the creator holds it, so they can work on it or delegate it.
                TaskAssignment.objects.create(task=task, assigned_by=None, assignee=creator)
            # Assigning at creation is the first link of the chain, not a delegation.
            for assignee in data['assignees']:
                TaskAssignment.objects.create(task=task, assigned_by=creator, assignee=assignee)
                TaskLog.objects.create(
                    task=task,
                    actor=creator,
                    event=TaskLog.Event.ASSIGNED,
                    target_user=assignee,
                )
            _notify(task, creator, Notification.Type.ASSIGNED, [a.id for a in data['assignees']])

        return _task_response(creator, task.pk, status.HTTP_201_CREATED)


def _notify(task, actor, type_: str, user_ids) -> None:
    """
    Saves a notification for each user; after commit, sends it live to their open apps
    (WebSocket) and as a push to their phones (FCM, for when the app is closed).
    """
    notifications = Notification.objects.bulk_create(
        Notification(user_id=user_id, task=task, type=type_, actor=actor) for user_id in user_ids
    )
    realtime.broadcast(notifications)
    push.schedule(notifications)


def _task_response(user, task_id: int, http_status=status.HTTP_200_OK) -> Response:
    """Serialize a single encrypted task, the caller's TaskKey, and referenced users."""
    task = _readable_tasks(user).filter(pk=task_id).first()
    if task is None:
        raise NotFound()
    return Response(
        {'task': EncryptedTaskSerializer(task).data, 'users': _task_users([task])},
        status=http_status,
    )


def _involved_users(task) -> set[int]:
    """Everyone who took part: the creator and everyone ever assigned or assigning."""
    ids = {task.created_by_id}
    for assigned_by, assignee in task.assignments.values_list('assigned_by', 'assignee'):
        ids.update((assigned_by, assignee))
    ids.discard(None)  # the creator's root row has no assigner
    return ids


class TaskDetailView(APIView):
    """
    `GET /tasks/<id>/`: one task I can read, `{ "task": {...}, "users": [...] }`.

    `PATCH /tasks/<id>/`: change it (see `TaskUpdateSerializer`). Only the creator and
    the people currently holding it can; someone who handed it on can still read it.
    Answers like `GET`. Status changes are logged and notified:
    `in-review` -> the creator is asked to review,
    `done` -> completion is recorded and everyone involved is notified.
    """

    permission_classes = (IsStandardUser,)

    def get(self, request, task_id: int):
        """Fetch one encrypted task readable by the authenticated Standard User."""
        return _task_response(request.user, task_id)

    def patch(self, request, task_id: int):
        """Update task metadata or re-encrypted content, logging changes and completion notifications."""
        user = request.user
        task = get_object_or_404(Task.objects.filter(keys__user=user), pk=task_id)
        my_active_link = (
            task.assignments.filter(assignee=user)
            .exclude(state=TaskAssignment.State.DELEGATED)
            .first()
        )
        if task.created_by_id != user.id and my_active_link is None:
            raise PermissionDenied('Only the creator and current holders can edit this task.')

        serializer = TaskUpdateSerializer(data=request.data, context={'task': task})
        serializer.is_valid(raise_exception=True)
        changes = serializer.validated_data
        old_status = task.status
        new_status = changes.get('status', old_status)

        with transaction.atomic():
            for field, value in changes.items():
                setattr(task, field, value)

            if new_status != old_status:
                if new_status == Task.Status.DONE:
                    task.completed_by = user
                    task.completed_at = timezone.now()
                elif old_status == Task.Status.DONE:
                    task.completed_by = None
                    task.completed_at = None
            task.save()

            # Field names only: the log never holds task content.
            edited = sorted(
                {'content' if f in ('ciphertext', 'nonce') else f for f in changes} - {'status'}
            )
            if edited:
                TaskLog.objects.create(
                    task=task, actor=user, event=TaskLog.Event.UPDATED,
                    details={'fields': edited},
                )

            if new_status != old_status:
                self._record_status_change(task, user, new_status, my_active_link)

        return _task_response(user, task.id)

    def _record_status_change(self, task, user, new_status, my_active_link):
        """Write TaskLog entries and send review/completion notifications on status transitions."""
        if new_status == Task.Status.IN_REVIEW:
            TaskLog.objects.create(task=task, actor=user, event=TaskLog.Event.REVIEW_REQUESTED)
            if task.created_by_id != user.id:
                _notify(task, user, Notification.Type.REVIEW_REQUESTED, [task.created_by_id])

        elif new_status == Task.Status.DONE:
            TaskLog.objects.create(task=task, actor=user, event=TaskLog.Event.COMPLETED)
            _notify(
                task, user, Notification.Type.COMPLETED,
                sorted(_involved_users(task) - {user.id}),
            )

        else:
            TaskLog.objects.create(
                task=task, actor=user, event=TaskLog.Event.UPDATED,
                details={'fields': ['status'], 'status': new_status},
            )


def _my_working_link(task, user) -> TaskAssignment:
    """My link on the task if I may delegate it now; 403 otherwise."""
    link = task.assignments.filter(assignee=user, state=TaskAssignment.State.WORKING).first()
    if link is None:
        raise PermissionDenied('Only someone working on this task can delegate it.')
    if task.delegation_count >= Task.MAX_DELEGATIONS:
        raise PermissionDenied(f'This task was already delegated {Task.MAX_DELEGATIONS} times.')
    return link


def _delegate_candidates(task, user):
    """
    Who `user` may hand `task` to: active, activated standard users (`role='user'`,
    E2EE keys set) in the task's team with a strictly higher rank number
    (`assignee.rank > delegator.rank`, where lower number = higher seniority),
    who have never had the task (not the creator, nor anyone in its chain).
    """
    had_it = {task.created_by_id, *task.assignments.values_list('assignee_id', flat=True)}
    return (
        User.objects.filter(
            team_memberships__team_id=task.team_id,
            role=AccountsUser.Role.USER,
            rank__gt=user.rank,
            must_change_password=False,
            public_key__isnull=False,
            is_active=True,
            is_agent=False,
        )
        .exclude(id__in=had_it)
        .order_by('rank', 'username')
    )


class DelegateCandidatesView(APIView):
    """
    `GET /users/canDelegate/?task_id=<id>`: activated standard users in the task's
    team with strictly higher rank number (`rank > request.user.rank`) who never had
    the task, each with their public key, rank, role, and team.
    """

    permission_classes = (IsStandardUser,)

    def get(self, request):
        """List eligible strictly-junior, activated team members who can receive this task."""
        try:
            task_id = int(request.query_params.get('task_id', ''))
        except ValueError:
            raise ValidationError({'task_id': 'Send the task id as a number.'})

        user = request.user
        task = get_object_or_404(Task.objects.filter(keys__user=user), pk=task_id)
        _my_working_link(task, user)
        candidates = _delegate_candidates(task, user).prefetch_related(
            Prefetch(
                'team_memberships',
                queryset=TeamMembership.objects.select_related('team'),
                to_attr='prefetched_team_memberships',
            )
        )
        return Response(TaskUserSerializer(candidates, many=True).data)


class TaskDelegateView(APIView):
    """
    `POST /task/delegate/`: hand my place on a task to one or more people (or a team).
    Enforces strictly higher rank (`assignee.rank > delegator.rank`), activated E2EE
    standard-user accounts, max 3 delegations, and no loops.
    """

    permission_classes = (IsStandardUser,)

    def post(self, request):
        """Atomically delegate the caller's active task slot to junior user(s) or a team."""
        serializer = TaskDelegateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = request.user
        user_ids = list(data['user_ids'])
        target_team_id = data['team_id']

        get_object_or_404(Task.objects.filter(keys__user=user), pk=data['task_id'])
        with transaction.atomic():
            # Locked, so two delegations at once can't both pass the limit.
            task = Task.objects.select_for_update().get(pk=data['task_id'])
            my_link = _my_working_link(task, user)

            via_team_id = my_link.via_team_id
            if target_team_id is not None:
                if my_link.via_team_id:
                    raise ValidationError(
                        {'team_id': 'In a group hand-off you can only pass your slot to one person.'}
                    )
                target_team = Team.objects.filter(pk=target_team_id).first()
                if target_team is None:
                    raise ValidationError({'team_id': 'Target team does not exist.'})
                had_it = {
                    task.created_by_id,
                    *task.assignments.values_list('assignee_id', flat=True),
                }
                members = list(
                    User.objects.filter(
                        team_memberships__team_id=target_team.id,
                        is_active=True,
                        is_agent=False,
                    )
                )
                if not members:
                    raise ValidationError({'team_id': 'Target team has no active members.'})
                for member in members:
                    if member.role != AccountsUser.Role.USER:
                        raise ValidationError(
                            {'team_id': 'All target team members must be standard users.'}
                        )
                    if member.must_change_password or not member.public_key:
                        raise ValidationError(
                            {
                                'team_id': (
                                    f'User "{member.username}" has not completed E2EE account setup.'
                                )
                            }
                        )
                    if member.rank <= user.rank:
                        raise ValidationError(
                            {
                                'team_id': (
                                    'Every target team member must have a strictly higher rank '
                                    f'number than yours (>{user.rank}).'
                                )
                            }
                        )
                    if member.id in had_it:
                        raise ValidationError(
                            {
                                'team_id': (
                                    f'User "{member.username}" has already received this task.'
                                )
                            }
                        )
                user_ids = [member.id for member in members]
                targets = {member.id: member for member in members}
                key_user_ids = {key['user'] for key in data['keys']}
                if key_user_ids != set(user_ids):
                    raise ValidationError(
                        {'keys': 'Send exactly one key for each member of the target team.'}
                    )
                via_team_id = target_team.id
            else:
                targets = {
                    target.id: target
                    for target in _delegate_candidates(task, user).filter(id__in=user_ids)
                }
                if len(targets) != len(user_ids):
                    raise ValidationError(
                        {
                            'user_ids': (
                                'You can only delegate to activated standard users in your team '
                                'with a strictly higher rank number who have never received this task.'
                            )
                        }
                    )
                if my_link.via_team_id and len(user_ids) != 1:
                    raise ValidationError(
                        {'user_ids': 'In a group hand-off you can pass your place to one person.'}
                    )

            my_link.state = TaskAssignment.State.DELEGATED
            my_link.save(update_fields=['state', 'updated_at'])
            Task.objects.filter(pk=task.pk).update(delegation_count=F('delegation_count') + 1)

            TaskKey.objects.bulk_create(
                TaskKey(
                    task=task,
                    user_id=key['user'],
                    encrypted_key=key['encrypted_key'],
                    key_nonce=key['key_nonce'],
                    wrapped_by=user,
                )
                for key in data['keys']
            )
            for target_id in user_ids:
                TaskAssignment.objects.create(
                    task=task,
                    assigned_by=user,
                    assignee=targets[target_id],
                    parent=my_link,
                    via_team_id=via_team_id,
                )
                TaskLog.objects.create(
                    task=task,
                    actor=user,
                    event=TaskLog.Event.DELEGATED,
                    target_user=targets[target_id],
                )
            _notify(task, user, Notification.Type.ASSIGNED, user_ids)
            log_audit_event(
                action=AuditLog.Action.TASK_DELEGATED,
                request=request,
                actor=user,
                details={'task_id': task.id, 'assignee_ids': user_ids},
            )

        # I keep my key, so I can still read it and see the chain.
        return _task_response(user, task.id)


class DeviceRegisterView(APIView):
    """
    `POST /devices/` `{ "token" }`: this phone's FCM token, so it gets pushes for the
    signed-in user. Call after sign-in and whenever the token changes. A token already
    registered to someone else moves to the caller (same phone, new account).
    `201` when new, `200` when it was already known.
    """

    permission_classes = (IsStandardUser,)

    def post(self, request):
        serializer = DeviceTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token = serializer.validated_data['token']

        with transaction.atomic():
            device = DeviceToken.objects.select_for_update().filter(token=token).first()
            created = device is None
            moved = not created and device.user_id != request.user.id
            if created:
                device = DeviceToken.objects.create(user=request.user, token=token)
            else:
                device.user = request.user
                device.save(update_fields=['user', 'last_seen_at'])
            if created or moved:
                # The token itself is a delivery address: never logged.
                log_audit_event(
                    action=AuditLog.Action.DEVICE_REGISTERED,
                    request=request,
                    actor=request.user,
                    details={'device_id': device.id},
                )

        return Response(
            {'id': device.id},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class DeviceUnregisterView(APIView):
    """
    `POST /devices/unregister/` `{ "token" }`: stop pushing to this phone, e.g. before
    signing out. Only removes the caller's own registration. `204` either way.
    """

    permission_classes = (IsActivatedUser,)

    def post(self, request):
        serializer = DeviceTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        device = DeviceToken.objects.filter(
            token=serializer.validated_data['token'], user=request.user
        ).first()
        if device is not None:
            device_id = device.id
            device.delete()
            log_audit_event(
                action=AuditLog.Action.DEVICE_REMOVED,
                request=request,
                actor=request.user,
                details={'device_id': device_id},
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class NotificationListView(APIView):
    """
    `GET /notifications/`: my latest notifications, newest first (at most
    `MAX_NOTIFICATIONS`). Each has the task id and who caused it, never task content.
    """

    permission_classes = (IsStandardUser,)
    MAX_NOTIFICATIONS = 100

    def get(self, request):
        notifications = Notification.objects.filter(user=request.user).select_related('actor')[
            : self.MAX_NOTIFICATIONS
        ]
        return Response(NotificationSerializer(notifications, many=True).data)
