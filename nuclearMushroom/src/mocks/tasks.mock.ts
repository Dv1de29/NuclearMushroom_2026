import type { Task, TaskAssignee, TaskPriority } from '@/types/task';

/**
 * Temporary task data, until the backend has a tasks endpoint.
 * Replace with API calls (see `src/services/api/`).
 */

const PEOPLE: TaskAssignee[] = [
  { id: 'p1', name: 'Mia Chen', imageUrl: 'https://i.pravatar.cc/100?img=47' },
  { id: 'p2', name: 'Sara Ruiz', imageUrl: 'https://i.pravatar.cc/100?img=45' },
  { id: 'p3', name: 'Tom Hale', imageUrl: 'https://i.pravatar.cc/100?img=12' },
  { id: 'p4', name: 'Ana Popa' },
];

const TITLES = [
  'Salon App Wireframe',
  'Marketing Website',
  'Onboarding Flow',
  'Payment Screen',
  'Dashboard Redesign',
  'Push Notifications',
  'Settings Page',
  'Landing Page Copy',
  'User Interviews',
  'Icon Set',
  'Release Notes',
  'Analytics Events',
];

const PRIORITIES: TaskPriority[] = ['high', 'medium', 'low'];

const makeTasks = (prefix: string, count: number, startDay: number): Task[] =>
  Array.from({ length: count }, (_, i) => {
    const day = String(startDay + i).padStart(2, '0');
    return {
      id: `${prefix}-${i + 1}`,
      title: TITLES[i % TITLES.length],
      priority: PRIORITIES[i % PRIORITIES.length],
      progress: (82 - i * 9 + 100) % 100,
      startTime: `2026-08-${day}T10:00:00`,
      endTime: `2026-08-${day}T18:00:00`,
      dueDate: `2026-08-${day}`,
      assignees: PEOPLE.slice(0, (i % 3) + 1),
    };
  });

export const MOCK_ONGOING_TASKS = makeTasks('ongoing', 12, 10);
export const MOCK_UPCOMING_TASKS = makeTasks('upcoming', 7, 20);

/** Looks up a mock task by id, across all the mock lists. */
export const findMockTask = (taskId: string): Task | undefined =>
  [...MOCK_ONGOING_TASKS, ...MOCK_UPCOMING_TASKS].find((task) => task.id === taskId);
