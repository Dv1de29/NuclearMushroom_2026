from rest_framework.throttling import SimpleRateThrottle


class _IPScopedRateThrottle(SimpleRateThrottle):
    """Per-IP rate throttle honoring DRF's NUM_PROXIES setting behind Caddy."""

    def get_cache_key(self, request, view):
        """Build a per-client-IP cache key for rate-limiting sensitive auth endpoints."""
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {
            'scope': self.scope,
            'ident': ident,
        }


class RegisterRateThrottle(_IPScopedRateThrottle):
    scope = 'auth_register'


class LoginRateThrottle(_IPScopedRateThrottle):
    scope = 'auth_login'


class RefreshRateThrottle(_IPScopedRateThrottle):
    scope = 'auth_refresh'


class PasswordChangeRateThrottle(_IPScopedRateThrottle):
    scope = 'auth_password'
