export type TaskPriority = 'high' | 'medium' | 'low';

export type TaskStatus = 'todo' | 'in-progress' | 'in-review' | 'done';

/** Someone on a task: its owner or a participant. */
export interface TaskPerson {
  id: string;
  username: string;
  /** Profile photo. Without one, their initials are shown. */
  imageUrl?: string;
}

export interface Task {
  id: string;
  title: string;
  /** The full description, shown on the Task page. */
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  /** Completion, 0–100. */
  progress: number;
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
