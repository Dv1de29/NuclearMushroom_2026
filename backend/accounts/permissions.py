from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission

from .models import User


class IsActivatedUser(BasePermission):
    """
    Passes only for authenticated, active, non-agent users who have completed
    first-login password setup and generated their E2EE keys.
    Unactivated users receive HTTP 403 with `{"detail": ..., "code": "setup_required"}`.
    """

    def has_permission(self, request, view) -> bool:
        """Allow only active human users who completed E2EE setup; raise setup_required otherwise."""
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if not user.is_active or user.is_agent:
            return False
        if user.must_change_password or not user.public_key:
            raise PermissionDenied(
                {'detail': 'Account setup required.', 'code': 'setup_required'}
            )
        return True


class IsAdminRole(IsActivatedUser):
    """Management-only permission: requires an activated account with role='admin'."""

    def has_permission(self, request, view) -> bool:
        """Restrict endpoint access exclusively to activated Administrator accounts."""
        if not super().has_permission(request, view):
            return False
        return request.user.role == User.Role.ADMIN


class IsStandardUser(IsActivatedUser):
    """Task-working permission: requires an activated account with role='user'."""

    def has_permission(self, request, view) -> bool:
        """Restrict endpoint access exclusively to activated Standard User accounts."""
        if not super().has_permission(request, view):
            return False
        return request.user.role == User.Role.USER
