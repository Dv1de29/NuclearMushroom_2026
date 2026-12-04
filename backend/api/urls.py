from django.urls import path

from . import views

urlpatterns = [
    path('health/', views.health, name='health'),
    path('tasks/', views.TaskListView.as_view(), name='task-list'),
    path('tasks/<int:task_id>/', views.TaskDetailView.as_view(), name='task-detail'),
    path('teams/', views.TeamListCreateView.as_view(), name='team-list'),
    path('teams/<int:team_id>/', views.TeamDetailView.as_view(), name='team-detail'),
    path(
        'teams/<int:team_id>/members/',
        views.TeamMemberAddView.as_view(),
        name='team-member-add',
    ),
]
