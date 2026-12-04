"""
URL configuration for config project.

Admin is intentionally not exposed. Auth routes are mounted both at root
(`/auth/...`, `/users/...`) and under `/api/` so they work seamlessly whether
the mobile client targets the root origin or `/api`.
"""
from django.urls import include, path

urlpatterns = [
    path('', include('accounts.urls')),
    path('api/', include(('accounts.urls', 'accounts_api'))),
    path('api/', include('api.urls')),
]
