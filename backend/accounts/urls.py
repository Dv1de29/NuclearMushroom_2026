from django.urls import path

from .views import (
    AdminUserDetailView,
    AdminUserListCreateView,
    ChangePasswordView,
    CompleteSetupView,
    CurrentUserView,
    LoginView,
    LogoutView,
    RefreshView,
    UserPublicKeyView,
)

urlpatterns = [
    path('auth/login', LoginView.as_view(), name='auth-login'),
    path('auth/login/', LoginView.as_view()),
    path('auth/complete-setup', CompleteSetupView.as_view(), name='auth-complete-setup'),
    path('auth/complete-setup/', CompleteSetupView.as_view()),
    path('auth/change-password', ChangePasswordView.as_view(), name='auth-change-password'),
    path('auth/change-password/', ChangePasswordView.as_view()),
    path('auth/refresh', RefreshView.as_view(), name='auth-refresh'),
    path('auth/refresh/', RefreshView.as_view()),
    path('auth/logout', LogoutView.as_view(), name='auth-logout'),
    path('auth/logout/', LogoutView.as_view()),
    path('user', CurrentUserView.as_view(), name='current-user'),
    path('user/', CurrentUserView.as_view()),
    path(
        'users/<int:user_id>/public-key',
        UserPublicKeyView.as_view(),
        name='user-public-key',
    ),
    path('users/<int:user_id>/public-key/', UserPublicKeyView.as_view()),
    path('admin/users', AdminUserListCreateView.as_view(), name='admin-user-list'),
    path('admin/users/', AdminUserListCreateView.as_view()),
    path(
        'admin/users/<int:user_id>',
        AdminUserDetailView.as_view(),
        name='admin-user-detail',
    ),
    path('admin/users/<int:user_id>/', AdminUserDetailView.as_view()),
]
