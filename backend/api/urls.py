from django.urls import path

from . import views

urlpatterns = [
    path('health/', views.health, name='health'),
    path('tasks/', views.TaskListView.as_view(), name='task-list'),
    path('tasks/<int:task_id>/', views.TaskDetailView.as_view(), name='task-detail'),
    path('devices/', views.DeviceRegisterView.as_view(), name='device-register'),
    path('notifications/', views.NotificationListView.as_view(), name='notification-list'),
    path('devices/unregister/', views.DeviceUnregisterView.as_view(), name='device-unregister'),
    path('task/delegate/', views.TaskDelegateView.as_view(), name='task-delegate'),
    path(
        'users/canDelegate/',
        views.DelegateCandidatesView.as_view(),
        name='task-delegate-candidates',
    ),
    path('teams/', views.TeamListCreateView.as_view(), name='team-list'),
    path('teams/<int:team_id>/', views.TeamDetailView.as_view(), name='team-detail'),
    path(
        'teams/<int:team_id>/members/',
        views.TeamMemberAddView.as_view(),
        name='team-member-add',
    ),
]
