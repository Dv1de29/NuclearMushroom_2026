export type TaskPriority = 'high' | 'medium' | 'low';

/** Every priority, highest first. */
export const TASK_PRIORITIES: readonly TaskPriority[] = ['high', 'medium', 'low'];

export const TASK_PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export type TaskStatus = 'todo' | 'in-progress' | 'in-review' | 'done';

/** Every status, in workflow order (as listed in the status picker). */
export const TASK_STATUSES: readonly TaskStatus[] = ['todo', 'in-progress', 'in-review', 'done'];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To do',
  'in-progress': 'In progress',
  'in-review': 'In review',
  done: 'Done',
};

/** Someone on a task: its owner or a participant. */
export interface TaskPerson {
  /** Django primary key. */
  id: number;
  username: string;
  /** Profile photo. Without one, their initials are shown. */
  imageUrl?: string;
  /** Set on delegate candidates: the task key is locked for them with it. */
  publicKey?: string;
}

export interface Task {
  /** Django primary key. */
  id: number;
  title: string;
  /** The full description, shown on the Task page. */
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  teamId: number;
  teamName: string;
  /** Who created the task. */
  owner: TaskPerson;
  participants: TaskPerson[];
  /**
   * First and last day of the task, ISO dates like `2026-08-25`, both included.
   * Equal for a one-day task. `endDate` is also the due date.
   */
  startDate: string;
  endDate: string;
}

/** The task fields the app can change (see `updateTask` in `store/tasks/tasks.thunks.ts`). */
export type TaskChanges = Partial<
  Pick<
    Task,
    | 'title'
    | 'description'
    | 'priority'
    | 'status'
    | 'startDate'
    | 'endDate'
  >
>;

/** What the Add Task form fills in; the server adds the id, owner and team (the owner's). */
export interface NewTask
  extends Pick<Task, 'title' | 'description' | 'priority' | 'status' | 'startDate' | 'endDate'> {
  /** Team members to assign it to (not yourself); may be empty. */
  assigneeIds: number[];
}
