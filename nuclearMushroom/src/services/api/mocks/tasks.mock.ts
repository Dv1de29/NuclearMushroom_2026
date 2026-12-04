import { addDays, startOfDay, toIsoDate } from '@/utils/date';

import type { TaskApiResponse, TaskPersonApiResponse } from '../api.types';

/**
 * Fake `GET /tasks/` response, in the backend's shape.
 * Dates are spread around today, so every list and the calendar have something to show.
 */

const PEOPLE: TaskPersonApiResponse[] = [
  { id: 'p1', username: 'Mia Chen', image_url: 'https://i.pravatar.cc/100?img=47' },
  { id: 'p2', username: 'Sara Ruiz', image_url: 'https://i.pravatar.cc/100?img=45' },
  { id: 'p3', username: 'Tom Hale', image_url: 'https://i.pravatar.cc/100?img=12' },
  { id: 'p4', username: 'Ana Popa', image_url: null },
  { id: 'p5', username: 'Leo Grant', image_url: 'https://i.pravatar.cc/100?img=33' },
  { id: 'p6', username: 'Ivy Moss', image_url: 'https://i.pravatar.cc/100?img=32' },
  { id: 'p7', username: 'Dan Brooks', image_url: 'https://i.pravatar.cc/100?img=59' },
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

const TEAMS = ['Design', 'Marketing', 'Mobile', 'Backend'];
const PRIORITIES: TaskApiResponse['priority'][] = ['high', 'medium', 'low'];
const STATUSES: TaskApiResponse['status'][] = ['in-progress', 'todo', 'in-review', 'done'];

const TASK_COUNT = 20;
/** The first task starts this many days before today; each next one a day later. */
const FIRST_START_OFFSET = -7;
/** Task lengths in days, cycled: some one-day tasks, some spanning several days. */
const TASK_LENGTHS_DAYS = [1, 3, 1, 5, 2];

const describe = (title: string, team: string) =>
  `${title} for the ${team} team.\n\n` +
  'Start from the latest research notes and the agreed scope. Share a first draft with ' +
  'the participants for feedback, then iterate on the comments before the end date.\n\n' +
  'Done means: reviewed by the owner, open questions answered, and the result linked here.';

const today = startOfDay(new Date());

export const MOCK_TASKS: TaskApiResponse[] = Array.from({ length: TASK_COUNT }, (_, i) => {
  const title = TITLES[i % TITLES.length];
  const teamName = TEAMS[i % TEAMS.length];
  const start = addDays(today, FIRST_START_OFFSET + i);
  const lastDay = addDays(start, TASK_LENGTHS_DAYS[i % TASK_LENGTHS_DAYS.length] - 1);
  return {
    id: `task-${i + 1}`,
    title,
    description: describe(title, teamName),
    priority: PRIORITIES[i % PRIORITIES.length],
    status: STATUSES[i % STATUSES.length],
    progress: (82 - i * 9 + 100) % 100,
    team_name: teamName,
    owner: PEOPLE[i % PEOPLE.length],
    // 1 to 6 people, so some tasks show the "+N participants" row.
    participants: PEOPLE.slice(0, (i % 6) + 1),
    start_date: toIsoDate(start),
    end_date: toIsoDate(lastDay),
  };
});
