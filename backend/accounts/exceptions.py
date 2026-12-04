from rest_framework.views import exception_handler

from .audit import log_audit_event
from .models import AuditLog


def audit_exception_handler(exc, context):
    """Log ACCESS_DENIED to AuditLog on 401/403 responses without leaking credentials."""
    response = exception_handler(exc, context)
    if response is not None and response.status_code in (401, 403):
        request = context.get('request')
        user = getattr(request, 'user', None) if request is not None else None
        actor = user if getattr(user, 'is_authenticated', False) else None
        details = {
            'path': getattr(request, 'path', ''),
            'method': getattr(request, 'method', ''),
            'status_code': response.status_code,
        }
        log_audit_event(
            action=AuditLog.Action.ACCESS_DENIED,
            request=request,
            actor=actor,
            details=details,
        )
    return response
