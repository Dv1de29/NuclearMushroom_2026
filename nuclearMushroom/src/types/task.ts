export type TaskPriority = 'high' | 'medium' | 'low';

/** Someone assigned to a task. */
export interface TaskAssignee {
  id: string;
  name: string;
  /** Profile photo. Without one, their initials are shown. */
  imageUrl?: string;
}

export interface Task {
  id: string;
  title: string;
  priority: TaskPriority;
  /** Completion, 0–100. */
  progress: number;
  /** ISO date-times for the working window, e.g. `2026-08-25T10:00:00`. */
  startTime: string;
  endTime: string;
  /** ISO date, e.g. `2026-08-25`. */
  dueDate: string;
  assignees: TaskAssignee[];
}
