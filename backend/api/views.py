from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
)
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.audit import log_audit_event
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
from .serializers import (
    EncryptedTaskSerializer,
    TaskCreateSerializer,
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
    return Response({'status': 'ok'})


def _teams_with_members():
    return Team.objects.prefetch_related(
        Prefetch(
            'memberships',
            queryset=TeamMembership.objects.select_related('user').order_by('joined_at', 'id'),
        )
    )


def _get_my_team(user, team_id: int) -> Team:
    """The team, if `user` is a member. Anyone else gets 404, so ids don't leak."""
    return get_object_or_404(_teams_with_members().filter(members=user), pk=team_id)


class TeamListCreateView(APIView):
    """
    `GET /teams/`: the teams I'm a member of, with their members.
    `POST /teams/` `{ "name" }`: create a team; I become its owner.
    """

    permission_classes = (IsAuthenticated,)

    def get(self, request):
        teams = _teams_with_members().filter(members=request.user).order_by('name', 'id')
        return Response(TeamSerializer(teams, many=True).data)

    def post(self, request):
        serializer = TeamCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            team = Team.objects.create(
                name=serializer.validated_data['name'], created_by=request.user
            )
            TeamMembership.objects.create(
                user=request.user, team=team, role=TeamMembership.Role.OWNER
            )
            log_audit_event(
                action=AuditLog.Action.TEAM_CREATED,
                request=request,
                actor=request.user,
                details={'team_id': team.id},
            )

        return Response(
            TeamSerializer(_get_my_team(request.user, team.id)).data,
            status=status.HTTP_201_CREATED,
        )


class TeamDetailView(APIView):
    """`GET /teams/<id>/`: one of my teams, with its members."""

    permission_classes = (IsAuthenticated,)

    def get(self, request, team_id: int):
        return Response(TeamSerializer(_get_my_team(request.user, team_id)).data)


class TeamMemberAddView(APIView):
    """
    `POST /teams/<id>/members/` `{ "email" }` or `{ "username" }`: add someone to a
    team. Only the team's owners can; they join as members.
    """

    permission_classes = (IsAuthenticated,)

    def post(self, request, team_id: int):
        team = _get_my_team(request.user, team_id)
        is_owner = TeamMembership.objects.filter(
            team=team, user=request.user, role=TeamMembership.Role.OWNER
        ).exists()
        if not is_owner:
            raise PermissionDenied('Only team owners can add members.')

        serializer = TeamMemberAddSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_member = serializer.validated_data['user']

        with transaction.atomic():
            _, created = TeamMembership.objects.get_or_create(user=new_member, team=team)
            if not created:
                raise ValidationError({'detail': 'That user is already in this team.'})
            log_audit_event(
                action=AuditLog.Action.TEAM_MEMBER_ADDED,
                request=request,
                actor=request.user,
                details={'team_id': team.id, 'member_id': new_member.id},
            )

        return Response(
            TeamSerializer(_get_my_team(request.user, team.id)).data,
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
    users = User.objects.filter(id__in=ids).order_by('id')
    return TaskUserSerializer(users, many=True).data


class TaskListView(APIView):
    """
    `GET /tasks/`: every task I can read, soonest end date first, as ciphertext.
    `{ "tasks": [...], "users": [...] }`; `users` holds everyone the tasks refer to.

    `POST /tasks/`: create a task (see `TaskCreateSerializer`). Answers like
    `GET /tasks/<id>/`, with `201`.
    """

    permission_classes = (IsAuthenticated,)

    def get(self, request):
        tasks = list(_readable_tasks(request.user))
        return Response(
            {
                'tasks': EncryptedTaskSerializer(tasks, many=True).data,
                'users': _task_users(tasks),
            }
        )

    def post(self, request):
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
            # Assigning at creation is the first link of the chain, not a delegation.
            for assignee in data['assignees']:
                TaskAssignment.objects.create(task=task, assigned_by=creator, assignee=assignee)
                TaskLog.objects.create(
                    task=task,
                    actor=creator,
                    event=TaskLog.Event.ASSIGNED,
                    target_user=assignee,
                )
                Notification.objects.create(
                    user=assignee,
                    task=task,
                    type=Notification.Type.ASSIGNED,
                    actor=creator,
                )

        created = _readable_tasks(creator).get(pk=task.pk)
        return Response(
            {'task': EncryptedTaskSerializer(created).data, 'users': _task_users([created])},
            status=status.HTTP_201_CREATED,
        )


class TaskDetailView(APIView):
    """`GET /tasks/<id>/`: one task I can read, `{ "task": {...}, "users": [...] }`."""

    permission_classes = (IsAuthenticated,)

    def get(self, request, task_id: int):
        task = get_object_or_404(_readable_tasks(request.user), pk=task_id)
        return Response(
            {
                'task': EncryptedTaskSerializer(task).data,
                'users': _task_users([task]),
            }
        )
