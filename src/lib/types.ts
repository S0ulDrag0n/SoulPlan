/**
 * Frontend types — camelCase, clean, and UI-friendly.
 * These are what React components and API responses consume.
 * Converted from DB row types via pure transform functions in transform.ts.
 */
export interface Board {
  id: string;
  name: string;
  projectId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  ownerId: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MemberType = 'user' | 'guest';
export type MemberRole = 'owner' | 'editor' | 'viewer';

export interface User {
  id: string;
  username: string;
  displayName: string | null;
  createdAt: string;
}

export interface Guest {
  id: string;
  name: string;
  createdAt: string;
}

export interface ProjectMember {
  id: string;
  projectId: string;
  memberType: MemberType;
  memberId: string;
  role: MemberRole;
  createdAt: string;
}

/** Shareable invite link for a project. */
export interface ProjectInvite {
  id: string;
  projectId: string;
  token: string;
  role: MemberRole;
  createdAt: string;
  expiresAt: string | null;
}

/** Session info returned by the auth API and stored client-side. */
export interface Session {
  token: string;
  memberType: MemberType;
  memberId: string;
  displayName: string;
}

export interface Release {
  id: string;
  boardId: string;
  name: string;
  position: number;
  targetDate: string | null;
  notes: string | null;
  createdAt: string;
  jiraReleaseId?: string | null;
}

export interface Sprint {
  id: string;
  releaseId: string;
  name: string;
  position: number;
  capacity: number;
  capacityUnit: string;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  createdAt: string;
  jiraSprintId?: string | null;
}

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in-progress' | 'done';
/** 'task' = concrete deliverable; 'spike' = timeboxed investigation of an unknown. */
export type TaskKind = 'task' | 'spike';

export interface Task {
  id: string;
  sprintId: string;
  title: string;
  description: string | null;
  estimate: number;
  color: string;
  isCritical: boolean;
  position: number;
  createdAt: string;
  assigneeId: string | null;
  priority: TaskPriority;
  updatedAt: string | null;
  status: TaskStatus;
  completedAt: string | null;
  kind: TaskKind;
  jiraIssueKey?: string | null;
  jiraIssueId?: string | null;
  jiraStatus?: string | null;
}

export interface Dependency {
  id: string;
  fromTaskId: string;
  toTaskId: string;
  createdAt: string;
}

/** Free-floating sticky note on the board canvas. (x, y) are in pan-space coords. */
export interface StickyNote {
  id: string;
  boardId: string;
  text: string;
  x: number;
  y: number;
  color: string;
  z: number;
  createdAt: string;
  updatedAt: string;
}

/** Polymorphic target type for a note connection. */
export type NoteConnectionTargetType = 'task' | 'sprint' | 'release';

/** A connection from a sticky note to a task, sprint, or release. */
export interface NoteConnection {
  id: string;
  noteId: string;
  toType: NoteConnectionTargetType;
  toId: string;
  createdAt: string;
}

/** Nested board state returned by GET /api/board */
export interface BoardState {
  board: Board;
  releases: (Release & {
    sprints: (Sprint & { tasks: Task[] })[];
  })[];
  dependencies: Dependency[];
  stickyNotes: StickyNote[];
  noteConnections: NoteConnection[];
}

/** Release with nested sprints & tasks — as used in BoardState */
export type ReleaseWithSprints = Release & {
  sprints: SprintWithTasks[];
};

/** Sprint with nested tasks — as used in BoardState */
export type SprintWithTasks = Sprint & {
  tasks: Task[];
};

/** Input shape for creating a task */
export interface CreateTaskInput {
  sprintId: string;
  title: string;
  description?: string | null;
  estimate?: number;
  color?: string;
  status?: TaskStatus;
  completedAt?: string | null;
  assigneeId?: string | null;
  priority?: TaskPriority;
  kind?: TaskKind;
}

/** Input shape for updating a task — all fields optional except id */
export interface UpdateTaskInput {
  id: string;
  title?: string;
  description?: string | null;
  estimate?: number;
  color?: string;
  isCritical?: boolean;
  sprintId?: string;
  position?: number;
  assigneeId?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  completedAt?: string | null;
  kind?: TaskKind;
}

/** Input shape for creating a release */
export interface CreateReleaseInput {
  boardId: string;
  name: string;
}

/** Input shape for updating a release */
export interface UpdateReleaseInput {
  id: string;
  name?: string;
  targetDate?: string | null;
  notes?: string | null;
}

/** Input shape for creating a sprint */
export interface CreateSprintInput {
  releaseId: string;
  name: string;
}

/** Input shape for updating a sprint */
export interface UpdateSprintInput {
  id: string;
  name?: string;
  capacity?: number;
  capacityUnit?: string;
  startDate?: string | null;
  endDate?: string | null;
  notes?: string | null;
}

/** Input shape for creating a sticky note. x/y are pan-space coords. */
export interface CreateStickyNoteInput {
  boardId: string;
  text?: string;
  x: number;
  y: number;
  color?: string;
}

/** Input shape for updating a sticky note. */
export interface UpdateStickyNoteInput {
  id: string;
  text?: string;
  x?: number;
  y?: number;
  color?: string;
  z?: number;
}

/** Input shape for creating a note connection. */
export interface CreateNoteConnectionInput {
  noteId: string;
  toType: NoteConnectionTargetType;
  toId: string;
}

// ─── Project / Auth input types ────────────────────────────

/** Input shape for creating a project. */
export interface CreateProjectInput {
  name: string;
}

/** Input shape for updating a project. */
export interface UpdateProjectInput {
  id: string;
  name?: string;
  isArchived?: boolean;
}

/** Input shape for user registration. */
export interface RegisterInput {
  username: string;
  password: string;
  displayName?: string;
}

/** Input shape for user login. */
export interface LoginInput {
  username: string;
  password: string;
}

/** Input shape for guest join. */
export interface JoinAsGuestInput {
  name: string;
}

/** Input shape for adding a project member. */
export interface AddProjectMemberInput {
  projectId: string;
  memberType: MemberType;
  memberId: string;
  role?: MemberRole;
}

/** Activity log entry — audit trail of mutations in a project. */
export interface ActivityLogEntry {
  id: string;
  projectId: string;
  memberId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  entityName: string | null;
  detail: string | null;
  createdAt: string;
}

// ─── Search & Filter types ────────────────────────────────

/** A task search result with release/sprint context for navigation. */
export interface SearchResult {
  id: string;
  title: string;
  sprintId: string;
  sprintName: string;
  releaseId: string;
  releaseName: string;
  estimate: number;
  color: string;
  isCritical: boolean;
}

/** Filter state for the project header filter bar. */
export interface TaskFilter {
  /** Filter by task status: 'todo' | 'in-progress' | 'done' | undefined (no filter) */
  status?: 'todo' | 'in-progress' | 'done';
  /** Filter by sprint ID, or undefined for no sprint filter */
  sprintId?: string;
  /** When true, show only tasks that have a Jira issue link */
  hasJira?: boolean;
}

/** Burndown chart data for a sprint. */
export interface BurndownData {
  totalPoints: number;
  completedPoints: number;
  remainingPoints: number;
  sprint: { id: string; name: string; startDate: string | null; endDate: string | null };
  idealLine: { day: number; date: string; remaining: number }[];
  actualLine: { day: number; date: string; remaining: number }[];
  tasks: { id: string; title: string; estimate: number; status: string; isCritical: boolean; createdAt: string; completedAt: string | null }[];
}

// ─── AI breakdown types ──────────────────────────────────────

/** One proposed task from an AI project-idea breakdown. */
export interface BreakdownTask {
  title: string;
  description: string;
  kind: TaskKind;
  estimate: number;
  /** For spikes: the concrete unknown this spike resolves. */
  unknowns?: string | null;
}

// ─── Jira types ──────────────────────────────────────────────

export type JiraType = 'cloud' | 'server';

export interface JiraConfig {
  id: string;
  projectId: string;
  baseUrl: string;
  email: string | null;
  jiraType: JiraType;
  boardId: string | null;
  /** Epic issue key (e.g. "ABC-12") whose children sync into this project. */
  epicKey: string | null;
  autoSync: boolean;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JiraSyncLog {
  id: string;
  projectId: string;
  direction: 'import' | 'export';
  entityType: string;
  entityId: string | null;
  jiraId: string | null;
  action: 'created' | 'updated' | 'skipped' | 'error';
  details: string | null;
  createdAt: string;
}

export interface JiraSprint {
  id: string;
  name: string;
  state: string;
  startDate: string | null;
  endDate: string | null;
  boardId: number | null;
}

export interface JiraIssue {
  id: string;
  key: string;
  summary: string;
  status: string;
  storyPoints: number | null;
  sprintId: string | null;
  assignee: string | null;
}

export interface UpdateJiraConfigInput {
  baseUrl?: string;
  email?: string | null;
  apiToken?: string | null;
  jiraType?: JiraType;
  boardId?: string | null;
  epicKey?: string | null;
  autoSync?: boolean;
}

export interface LinkJiraInput {
  jiraId: string;
  entityType: 'release' | 'sprint' | 'task';
  entityId: string;
}
