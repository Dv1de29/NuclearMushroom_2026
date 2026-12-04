import type { TaskHandoff, TaskPerson } from '@/types/task';

/** One person in the drawn chain. */
export interface ChainNode {
  /** `owner` for the root, otherwise the hand-off's id. */
  key: string;
  person: TaskPerson;
  /** The owner, drawn at the top. */
  isOwner: boolean;
  /**
   * Whether they still hold the task. On the owner: `true` only when they kept it for
   * themselves and haven't passed it on.
   */
  isWorking: boolean;
  isViaGroup: boolean;
  /** Row, 0 for the owner. */
  depth: number;
  /** Column of its center; a parent sits halfway across its children, so may be x.5. */
  column: number;
}

export interface ChainEdge {
  from: string;
  to: string;
}

export interface ChainLayout {
  nodes: ChainNode[];
  edges: ChainEdge[];
  /** Columns the widest row needs (at least 1). */
  columns: number;
  /** Rows, owner included. */
  rows: number;
}

interface TreeNode {
  node: Omit<ChainNode, 'depth' | 'column'>;
  children: TreeNode[];
}

/**
 * Lays a task's hand-offs out as a top-down tree: the owner on top, then everyone who
 * received it from the one above. Leaves take one column each, left to right in the
 * order they got the task; a parent sits centered over its children.
 *
 * `handoffs` must be oldest first (as `Task.handoffs` is).
 */
export function layoutHistoryChain(owner: TaskPerson, handoffs: TaskHandoff[]): ChainLayout {
  const root: TreeNode = {
    node: { key: 'owner', person: owner, isOwner: true, isWorking: false, isViaGroup: false },
    children: [],
  };

  // The owner's own step (a task kept for themselves) is the root, not a child of it.
  const ownStep = handoffs.find((step) => step.assignedBy === undefined);
  if (ownStep) root.node.isWorking = ownStep.state === 'working';

  const byId = new Map<number, TreeNode>();
  if (ownStep) byId.set(ownStep.id, root);
  for (const step of handoffs) {
    if (step === ownStep) continue;
    byId.set(step.id, {
      node: {
        key: String(step.id),
        person: step.assignee,
        isOwner: false,
        isWorking: step.state === 'working',
        isViaGroup: step.isViaGroup,
      },
      children: [],
    });
  }
  for (const step of handoffs) {
    if (step === ownStep) continue;
    // A parent we weren't sent still shows the step, straight under the owner.
    const parent = (step.parentId !== null && byId.get(step.parentId)) || root;
    parent.children.push(byId.get(step.id)!);
  }

  const nodes: ChainNode[] = [];
  const edges: ChainEdge[] = [];
  let nextLeafColumn = 0;
  let rows = 0;

  const place = (tree: TreeNode, depth: number): number => {
    rows = Math.max(rows, depth + 1);
    const index = nodes.length;
    nodes.push({ ...tree.node, depth, column: 0 });

    let column: number;
    if (tree.children.length === 0) {
      column = nextLeafColumn++;
    } else {
      const childColumns = tree.children.map((child) => {
        edges.push({ from: tree.node.key, to: child.node.key });
        return place(child, depth + 1);
      });
      column = (childColumns[0] + childColumns[childColumns.length - 1]) / 2;
    }
    nodes[index].column = column;
    return column;
  };
  place(root, 0);

  return { nodes, edges, columns: Math.max(nextLeafColumn, 1), rows };
}
