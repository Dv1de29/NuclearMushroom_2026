from django.urls import path

from .views import (
    CurrentUserView,
    LoginView,
    LogoutView,
    RefreshView,
    RegisterView,
    UserPublicKeyView,
)

urlpatterns = [
    path('auth/register', RegisterView.as_view(), name='auth-register'),
    path('auth/register/', RegisterView.as_view()),
    path('auth/login', LoginView.as_view(), name='auth-login'),
    path('auth/login/', LoginView.as_view()),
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
]
