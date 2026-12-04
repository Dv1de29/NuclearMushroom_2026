import { addDays, startOfDay, toIsoDate } from '@/utils/date';

import { ApiError } from '../api-error';
import type {
  CreateTaskApiRequest,
  DelegateTaskApiRequest,
  TaskApiResponse,
  TaskPersonApiResponse,
  UpdateTaskApiRequest,
} from '../api.types';
import { MOCK_USER } from './user.mock';

/**
 * Fake `GET /tasks/` response, in the backend's shape.
 * Dates are spread around today, so every list and the calendar have something to show.
 */

const PEOPLE: TaskPersonApiResponse[] = [
  { id: 2, username: 'Mia Chen', image_url: 'https://i.pravatar.cc/100?img=47' },
  { id: 3, username: 'Sara Ruiz', image_url: 'https://i.pravatar.cc/100?img=45' },
  { id: 4, username: 'Tom Hale', image_url: 'https://i.pravatar.cc/100?img=12' },
  { id: 5, username: 'Ana Popa', image_url: null },
  { id: 6, username: 'Leo Grant', image_url: 'https://i.pravatar.cc/100?img=33' },
  { id: 7, username: 'Ivy Moss', image_url: 'https://i.pravatar.cc/100?img=32' },
  { id: 8, username: 'Dan Brooks', image_url: 'https://i.pravatar.cc/100?img=59' },
  // On no task at first: always someone to delegate to.
  { id: 9, username: 'Nora Vance', image_url: 'https://i.pravatar.cc/100?img=44' },
  { id: 10, username: 'Omar Haddad', image_url: 'https://i.pravatar.cc/100?img=53' },
  { id: 11, username: 'Eva Lind', image_url: null },
];

/** How many of `PEOPLE` get put on tasks; the rest are only delegation candidates. */
const ASSIGNABLE_PEOPLE = 7;

/** The mock user (`GET /user/`) as a task person. */
const ME: TaskPersonApiResponse = {
  id: MOCK_USER.id,
  username: MOCK_USER.username,
  image_url: MOCK_USER.image_url,
};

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
    id: i + 1,
    title,
    description: describe(title, teamName),
    priority: PRIORITIES[i % PRIORITIES.length],
    status: STATUSES[i % STATUSES.length],
    progress: (82 - i * 9 + 100) % 100,
    team_name: teamName,
    owner: PEOPLE[i % ASSIGNABLE_PEOPLE],
    // 1 to 6 people, so some tasks show the "+N participants" row. The mock user is on
    // every other task, so some show the Delegate row and some don't.
    participants:
      i % 2 === 0
        ? [ME, ...PEOPLE.slice(0, i % 6)]
        : PEOPLE.slice(0, (i % 6) + 1),
    start_date: toIsoDate(start),
    end_date: toIsoDate(lastDay),
  };
});

/**
 * Fake `PATCH /tasks/<id>/`: applies the changes to the mock list, like a server would,
 * so later fetches in this session return them too. Unknown ids fail with a 404.
 */
export const patchMockTask = (taskId: number, changes: UpdateTaskApiRequest): TaskApiResponse => {
  const task = MOCK_TASKS.find((t) => t.id === taskId);
  if (!task) {
    throw new ApiError(404, { detail: 'Not found.' }, 'PATCH', `/tasks/${taskId}/`);
  }
  return Object.assign(task, changes);
};

/**
 * Fake `POST /tasks/`: adds the task to the mock list, owned by the mock user, so later
 * fetches in this session return it too.
 */
export const createMockTask = (request: CreateTaskApiRequest): TaskApiResponse => {
  const task: TaskApiResponse = {
    ...request,
    // Next free id, like a database sequence.
    id: Math.max(0, ...MOCK_TASKS.map((t) => t.id)) + 1,
    progress: 0,
    owner: ME,
    participants: [ME],
  };
  MOCK_TASKS.push(task);
  return task;
};

const findMockTask = (taskId: number, method: string, url: string): TaskApiResponse => {
  const task = MOCK_TASKS.find((t) => t.id === taskId);
  if (!task) throw new ApiError(404, { detail: 'Not found.' }, method, url);
  return task;
};

/** Fake `GET /tasks/<id>/`. Unknown ids fail with a 404. */
export const getMockTask = (taskId: number): TaskApiResponse =>
  findMockTask(taskId, 'GET', `/tasks/${taskId}/`);

/** Fake `GET /users/canDelegate/?task_id=<id>`: everyone not already on the task. */
export const getMockDelegateCandidates = (taskId: number): TaskPersonApiResponse[] => {
  const task = findMockTask(taskId, 'GET', '/users/canDelegate/');
  const onTask = new Set(task.participants.map((p) => p.id));
  return PEOPLE.filter((person) => !onTask.has(person.id));
};

/**
 * Fake `POST /task/delegate/`: takes the mock user off the task and puts the picked
 * people on it, so the next `GET /tasks/<id>/` shows the change.
 */
export const delegateMockTask = ({ task_id, user_ids }: DelegateTaskApiRequest): void => {
  const task = findMockTask(task_id, 'POST', '/task/delegate/');
  const onTask = new Set(task.participants.map((p) => p.id));
  const delegates = PEOPLE.filter((p) => user_ids.includes(p.id) && !onTask.has(p.id));
  task.participants = [...task.participants.filter((p) => p.id !== ME.id), ...delegates];
};
