'use client';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { DndContext, DragOverlay, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import type { DragStartEvent, DragEndEvent } from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import ReleaseBlock from '@/components/ReleaseBlock';
import EditTaskModal from '@/components/EditTaskModal';
import EditReleaseModal from '@/components/EditReleaseModal';
import EditSprintModal from '@/components/EditSprintModal';
import DependencyLines from '@/components/DependencyLines';
import { DependencyConnectorProvider } from '@/components/DependencyConnector';
import StickyNote from '@/components/StickyNote';
import NoteConnectionLines from '@/components/NoteConnectionLines';
import { NoteConnectorProvider, useNoteConnector } from '@/components/NoteConnector';
import PanCanvas from '@/components/PanCanvas';
import ThemeToggle from '@/components/ThemeToggle';
import AuthForm from '@/components/AuthForm';
import ProjectSwitcher from '@/components/ProjectSwitcher';
import ShareDialog from '@/components/ShareDialog';
import { JiraConfigDialog } from '@/components/JiraConfigDialog';
import { JiraSyncPanel } from '@/components/JiraSyncPanel';
import { JiraTaskMatcher } from '@/components/JiraTaskMatcher';
import BoardTitle from '@/components/BoardTitle';
import CursorOverlay from '@/components/CursorOverlay';
import PresenceBar from '@/components/PresenceBar';
import BurndownChart from '@/components/BurndownChart';
import AIBreakdownDialog from '@/components/AIBreakdownDialog';
import ActivityLogPanel from '@/components/ActivityLogPanel';
import TaskDetailPanel from '@/components/TaskDetailPanel';
import SearchBar from '@/components/SearchBar';
import FilterBar from '@/components/FilterBar';
import { Icon } from '@/components/Icon';
import HeaderMenu from '@/components/HeaderMenu';
import UserMenu from '@/components/UserMenu';
import { applyTaskFilter } from '@/lib/filter';
import { useAuth } from '@/components/AuthProvider';
import { useBoard } from '@/hooks/useBoard';
import { useTaskMutations } from '@/hooks/useTaskMutations';
import { useRealtime } from '@/hooks/useRealtime';
import { findTaskById, resolveDropTarget } from '@/lib/transform';
import type { Task, Release, Sprint, StickyNote as StickyNoteModel, NoteConnectionTargetType, Project, MemberRole, ProjectMember, TaskFilter } from '@/lib/types';
import * as api from '@/lib/api';

const STICKY_COLORS = ['yellow', 'pink', 'blue', 'green', 'purple'] as const;
type StickyColor = (typeof STICKY_COLORS)[number];

export default function Home() {
  const { session, loading: authLoading } = useAuth();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  // Restore last-used project from localStorage on mount.
  useEffect(() => {
    const saved = localStorage.getItem('soulplan-selected-project');
    if (saved) setSelectedProjectId(saved);
  }, []);

  // Persist selected project whenever it changes.
  useEffect(() => {
    if (selectedProjectId) {
      localStorage.setItem('soulplan-selected-project', selectedProjectId);
    } else {
      localStorage.removeItem('soulplan-selected-project');
    }
  }, [selectedProjectId]);

  // Show auth form if not logged in (but allow guest browsing — if no auth
  // requirement is desired for read-only, this gate can be relaxed later).
  // For now, allow unauthenticated access to keep backward compat — the
  // default board still works. Auth is required only for creating projects.
  const { boardState, setBoardState, loading, error, reload } = useBoard(selectedProjectId ?? undefined);
  const { saving, error: mutationError, moveTask, createTask, saveTask, deleteTask, reorderTasks } = useTaskMutations(boardState, reload, setBoardState, selectedProjectId);
  const { cursors, presence, sendCursor, editing, sendEditing } = useRealtime(selectedProjectId, session, {
    onBoardUpdate: () => debouncedReload(),
  });
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editingRelease, setEditingRelease] = useState<Release | null>(null);
  const [editingSprint, setEditingSprint] = useState<Sprint | null>(null);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [showJiraConfig, setShowJiraConfig] = useState(false);
  const [showJiraSync, setShowJiraSync] = useState(false);
  const [jiraMatcherTask, setJiraMatcherTask] = useState<Task | null>(null);
  const [jiraConfigured, setJiraConfigured] = useState(false);
  const [userRole, setUserRole] = useState<MemberRole | null>(null);
  const [jumpPan, setJumpPan] = useState<{ x: number; y: number } | null>(null);
  const [showActivityLog, setShowActivityLog] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [taskFilter, setTaskFilter] = useState<TaskFilter | null>(null);
  const [burndownSprint, setBurndownSprint] = useState<{ id: string; name: string } | null>(null);
  const [showAiBreakdown, setShowAiBreakdown] = useState(false);

  // Ref to always-read-latest boardState in async DnD handlers
  const boardStateRef = useRef(boardState);
  boardStateRef.current = boardState;

  // Ref for the scrollable board container (for dependency lines)
  const boardContainerRef = useRef<HTMLDivElement>(null);

  // Debounced reload — coalesces rapid board-update events from multiple
  // collaborators into a single board fetch (avoids stampede when several
  // mutations arrive within a short window).
  const reloadTimerRef = useRef<number | null>(null);
  const debouncedReload = useCallback(() => {
    if (reloadTimerRef.current) window.clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = window.setTimeout(() => {
      reloadTimerRef.current = null;
      reload();
    }, 300);
  }, [reload]);

  // Fetch the current user's role in the selected project.
  const isOwner = userRole === 'owner';

  // Task id → title lookup for dependency badge tooltips (board-wide, since
  // dependencies can cross sprints).
  const taskTitles = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of boardState?.releases ?? []) {
      for (const s of r.sprints) {
        for (const t of s.tasks) m.set(t.id, t.title);
      }
    }
    return m;
  }, [boardState]);

  // Compute set of task IDs that match the current filter (null = no filter, all visible)
  const allSprints = boardState?.releases.flatMap(r => r.sprints) ?? [];
  const filteredTaskIds = taskFilter ? applyTaskFilter(boardState, taskFilter) : null;
  const dimmedTaskIds = filteredTaskIds !== null ? new Set(
    (boardState?.releases.flatMap(r => r.sprints.flatMap(s => s.tasks)) ?? [])
      .filter(t => !filteredTaskIds.has(t.id))
      .map(t => t.id)
  ) : null;

  // Build a taskId → editor name map from the realtime editing indicators.
  // Filters out the current user's own editing state (only show others).
  const editingByTask = new Map<string, string>();
  if (editing.size > 0 && session) {
    for (const [, ind] of editing) {
      if (ind.target === 'task' && ind.memberId !== session.memberId) {
        editingByTask.set(ind.targetId, ind.memberName);
      }
    }
  }
  useEffect(() => {
    if (session && selectedProjectId) {
      api.fetchProjectMembers(selectedProjectId)
        .then((members) => {
          setProjectMembers(members);
          const me = members.find((m) => m.memberId === session.memberId);
          setUserRole(me?.role ?? null);
        })
        .catch(() => { setUserRole(null); setProjectMembers([]); });
    } else {
      setUserRole(null);
      setProjectMembers([]);
    }
  }, [session, selectedProjectId]);

  // Belt-and-suspenders: if the board fetch fails because the user isn't a
  // member of the selected project (e.g. a stale localStorage project ID
  // from a previous user), clear it so the project picker renders instead
  // of the raw error screen.
  useEffect(() => {
    if (error && /not a member/i.test(error) && selectedProjectId) {
      localStorage.removeItem('soulplan-selected-project');
      setSelectedProjectId(null);
    }
  }, [error, selectedProjectId]);
  // Check if Jira is configured for the selected project.
  useEffect(() => {
    if (!selectedProjectId) {
      setJiraConfigured(false);
      return;
    }
    api.fetchJiraConfig(selectedProjectId)
      .then(c => { setJiraConfigured(!('configured' in c && c.configured === false)); })
      .catch(() => setJiraConfigured(false));
  }, [selectedProjectId]);

  const handleRenameBoard = useCallback(async (name: string) => {
    if (!boardState || !selectedProjectId) return;
    await api.updateBoardName(boardState.board.id, name, selectedProjectId);
    setBoardState({ ...boardState, board: { ...boardState.board, name } });
  }, [boardState, selectedProjectId, setBoardState]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  // ─── DnD handlers ─────────────────────────────────────────

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const state = boardStateRef.current;
    if (!state) return;
    const task = findTaskById(state, String(event.active.id));
    setActiveTask(task ?? null);
  }, []);

  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    setActiveTask(null);
    const { active, over } = event;
    const state = boardStateRef.current;
    if (!over || !state) return;

    const taskId = String(active.id);

    // resolveDropTarget returns { sprintId, insertIndex }
    const drop = resolveDropTarget(state, over.id);
    if (!drop) return;

    const { sprintId: targetSprintId, insertIndex } = drop;
    const activeSprintId = findTaskById(state, taskId)?.sprintId;

    if (activeSprintId === targetSprintId) {
      // Same sprint — reorder within
      const sprint = state.releases
        .flatMap(r => r.sprints)
        .find(s => s.id === targetSprintId);
      if (!sprint) return;

      const oldIndex = sprint.tasks.findIndex(t => t.id === taskId);
      if (oldIndex === -1) return;

      // If dropped on same position, no-op
      if (oldIndex === insertIndex || (insertIndex === sprint.tasks.length && oldIndex === sprint.tasks.length - 1)) return;

      // Use arrayMove for same-sprint reorder
      const reordered = arrayMove(sprint.tasks, oldIndex, insertIndex);
      const positionUpdates = reordered.map((t, i) => ({
        id: t.id,
        position: i,
      }));
      await reorderTasks(positionUpdates, targetSprintId);
      return;
    }

    // Cross-sprint move — pass insertIndex so task lands at the right position
    await moveTask(taskId, targetSprintId, insertIndex);
  }, [moveTask, reorderTasks]);

  // Re-draw dependency lines after drag operations settle
  const handleDragEndAndRefresh = useCallback(async (event: DragEndEvent) => {
    await handleDragEnd(event);
    // Lines will update via ResizeObserver and boardState change,
    // but add a small delay for DOM to settle after drag
    setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
  }, [handleDragEnd]);

  // ─── Dependency creation / deletion ────────────────────────

  const handleCreateDependency = useCallback(async (fromTaskId: string, toTaskId: string) => {
    try {
      await api.createDependency(fromTaskId, toTaskId, selectedProjectId ?? undefined);
    } catch (err) {
      console.error('Failed to create dependency:', err);
    }
    reload();
  }, [reload, selectedProjectId]);

  const handleDeleteDependency = useCallback(async (depId: string) => {
    try {
      await api.deleteDependency(depId, selectedProjectId ?? undefined);
    } catch (err) {
      console.error('Failed to delete dependency:', err);
    }
    reload();
  }, [reload, selectedProjectId]);

  // ─── Jump to task (for search results + dependency badges) ───
  // Opens the task detail panel (same as clicking a card).

  const handleJumpToTask = useCallback((taskId: string) => {
    const state = boardStateRef.current;
    if (!state) return;
    const task = findTaskById(state, taskId);
    if (task) setSelectedTask(task);
  }, []);

  // ─── CRUD handlers ────────────────────────────────────────

  const handleAddRelease = useCallback(async () => {
    const state = boardStateRef.current;
    if (!state) return;
    await api.createRelease({ boardId: state.board.id, name: `Release ${state.releases.length + 1}` }, selectedProjectId ?? undefined);
    reload();
  }, [reload, selectedProjectId]);

  // ─── Board navigation ──────────────────────────────────────
  // Pan the canvas to center any board element (release or sprint column).
  const panRef = useRef({ x: 0, y: 0 });
  const panToElement = useCallback((attr: string, id: string) => {
    const container = boardContainerRef.current;
    if (!container) return;
    const el = container.querySelector(`[${attr}="${id}"]`) as HTMLElement | null;
    if (!el) return;
    // Element position in content-space = elementRect - containerRect - currentPan
    // Then newPan = viewportCenter - containerOrigin - contentPos
    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const cur = panRef.current;
    const contentX = elRect.left - containerRect.left - cur.x;
    const contentY = elRect.top - containerRect.top - cur.y;
    // Center horizontally, top-align with header offset vertically
    const newPanX = window.innerWidth / 2 - containerRect.left - contentX - elRect.width / 2;
    const newPanY = 80 - containerRect.top - contentY;
    setJumpPan({ x: newPanX, y: newPanY });
  }, []);
  const scrollToRelease = useCallback((releaseId: string) => panToElement('data-release-id', releaseId), [panToElement]);
  const scrollToSprint = useCallback((sprintId: string) => panToElement('data-sprint-id', sprintId), [panToElement]);

  const handleAddSprint = useCallback(async (releaseId: string) => {
    const state = boardStateRef.current;
    const release = state?.releases.find(r => r.id === releaseId);
    await api.createSprint({ releaseId, name: `Sprint ${(release?.sprints.length ?? 0) + 1}` }, selectedProjectId ?? undefined);
    reload();
  }, [reload, selectedProjectId]);

  const handleSelectProject = useCallback((project: Project | null) => {
    const newId = project?.id ?? null;
    if (newId === selectedProjectId) {
      // Same project re-selected — just reload, don't clear state
      reload();
      return;
    }
    setSelectedProjectId(newId);
    // Clear boardState so useBoard reloads for the new project
    setBoardState(null);
  }, [setBoardState, selectedProjectId, reload]);

  // ─── Cursor tracking for realtime ──────────────────────────
  // Send content-space coordinates: mouse position minus the container's
  // viewport origin.  The container lives inside the pannable content, so
  // its rect already includes the pan offset — no separate pan tracking
  // needed.  Each receiver adds their own container origin to render.
  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!session || !selectedProjectId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    sendCursor(e.clientX - rect.left, e.clientY - rect.top);
  }, [session, selectedProjectId, sendCursor]);

  const handleAddTask = useCallback(async (sprintId: string) => {
    await createTask(sprintId, 'New Task');
  }, [createTask]);

  const handleSaveTask = useCallback(async (task: Task) => {
    await saveTask(task);
    setEditingTask(null);
  }, [saveTask]);

  const handleDeleteTask = useCallback(async (id: string) => void deleteTask(id), [deleteTask]);

  const handleEditRelease = useCallback(async (id: string, data: { name?: string; targetDate?: string | null; notes?: string | null }) => {
    await api.updateRelease(id, data, selectedProjectId ?? undefined);
    setEditingRelease(null);
    reload();
  }, [reload, selectedProjectId]);

  const handleDeleteRelease = useCallback(async (id: string) => {
    if (!confirm('Delete this release and all its sprints and tasks?')) return;
    await api.deleteRelease(id, selectedProjectId ?? undefined);
    reload();
  }, [reload, selectedProjectId]);

  const handleEditSprint = useCallback(async (id: string, data: {
    name?: string; capacity?: number; capacityUnit?: string;
    startDate?: string | null; endDate?: string | null; notes?: string | null;
  }) => {
    await api.updateSprint(id, data, selectedProjectId ?? undefined);
    setEditingSprint(null);
    reload();
  }, [reload, selectedProjectId]);

  const handleDeleteSprint = useCallback(async (id: string) => {
    if (!confirm('Delete this sprint and all its tasks?')) return;
    await api.deleteSprint(id, selectedProjectId ?? undefined);
    reload();
  }, [reload, selectedProjectId]);

  // ─── Sticky note handlers ─────────────────────────────────

  const handleAddSticky = useCallback(async () => {
    const state = boardStateRef.current;
    if (!state) return;
    // Place new note at a default position; queries.findFreeNotePosition
    // will bump it if there's a collision.
    await api.createStickyNote({
      boardId: state.board.id,
      x: 400,
      y: 50,
      color: 'yellow',
    }, selectedProjectId ?? undefined);
    reload();
  }, [reload, selectedProjectId]);

  const handleMoveSticky = useCallback(async (id: string, x: number, y: number) => {
    // Optimistic update
    setBoardState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        stickyNotes: prev.stickyNotes.map((n) =>
          n.id === id ? { ...n, x, y } : n
        ),
      };
    });
    try {
      await api.updateStickyNote(id, { x, y }, selectedProjectId ?? undefined);
    } catch (err) {
      console.error('Failed to move sticky note:', err);
      reload();
    }
  }, [reload, setBoardState, selectedProjectId]);

  const handleTextChangeSticky = useCallback(async (id: string, text: string) => {
    setBoardState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        stickyNotes: prev.stickyNotes.map((n) =>
          n.id === id ? { ...n, text } : n
        ),
      };
    });
    try {
      await api.updateStickyNote(id, { text }, selectedProjectId ?? undefined);
    } catch (err) {
      console.error('Failed to update sticky note text:', err);
      reload();
    }
  }, [reload, setBoardState, selectedProjectId]);

  const handleDeleteSticky = useCallback(async (id: string) => {
    // Optimistic
    setBoardState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        stickyNotes: prev.stickyNotes.filter((n) => n.id !== id),
        noteConnections: prev.noteConnections.filter((c) => c.noteId !== id),
      };
    });
    try {
      await api.deleteStickyNote(id, selectedProjectId ?? undefined);
    } catch (err) {
      console.error('Failed to delete sticky note:', err);
      reload();
    }
  }, [reload, setBoardState, selectedProjectId]);

  const handleColorCycleSticky = useCallback(async (id: string) => {
    const state = boardStateRef.current;
    if (!state) return;
    const note = state.stickyNotes.find((n) => n.id === id);
    if (!note) return;
    const idx = STICKY_COLORS.indexOf(note.color as StickyColor);
    const nextColor = STICKY_COLORS[(idx + 1) % STICKY_COLORS.length];
    setBoardState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        stickyNotes: prev.stickyNotes.map((n) =>
          n.id === id ? { ...n, color: nextColor } : n
        ),
      };
    });
    try {
      await api.updateStickyNote(id, { color: nextColor }, selectedProjectId ?? undefined);
    } catch (err) {
      console.error('Failed to update sticky note color:', err);
      reload();
    }
  }, [reload, setBoardState, selectedProjectId]);

  // ─── Note connection handlers ─────────────────────────────

  const handleCreateNoteConnection = useCallback(
    async (noteId: string, toType: NoteConnectionTargetType, toId: string) => {
      try {
        await api.createNoteConnection({ noteId, toType, toId }, selectedProjectId ?? undefined);
      } catch (err) {
        console.error('Failed to create note connection:', err);
      }
      reload();
    },
    [reload, selectedProjectId]
  );

  const handleDeleteNoteConnection = useCallback(async (id: string) => {
    setBoardState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        noteConnections: prev.noteConnections.filter((c) => c.id !== id),
      };
    });
    try {
      await api.deleteNoteConnection(id, selectedProjectId ?? undefined);
    } catch (err) {
      console.error('Failed to delete note connection:', err);
      reload();
    }
  }, [reload, setBoardState, selectedProjectId]);

  // ─── Render ───────────────────────────────────────────────

  // Not authenticated → show login form
  if (!session && !authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900">
        <AuthForm />
      </div>
    );
  }

  if (authLoading || (loading && !boardState)) {
    return (
    <div className="h-screen flex flex-col bg-gray-100 dark:bg-gray-900">
      <div className="h-14 glass-header border-b border-gray-200 dark:border-gray-700 shrink-0" />
      <div className="flex-1 p-8 space-y-4">
        <div className="h-8 w-48 shimmer rounded-lg" />
        <div className="flex gap-4">
          <div className="h-64 w-72 shimmer rounded-xl" />
          <div className="h-64 w-72 shimmer rounded-xl" />
          <div className="h-64 w-72 shimmer rounded-xl" />
        </div>
      </div>
    </div>
  );
  }

  // No project selected → prompt user to pick or create one
  if (!selectedProjectId) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-100 dark:bg-gray-900 gap-4">
        <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100">SoulPlan</h1>
        <p className="text-gray-500 dark:text-gray-400">
          {session?.memberType === 'guest'
            ? 'Select a project from the sidebar to start collaborating.'
            : 'Create a project or select one from the sidebar to get started.'}
        </p>
        <div className="flex gap-3">
          {session?.memberType === 'user' && (
            <p className="text-sm text-gray-400 dark:text-gray-500">Use the project switcher in the top-left to create or select a project.</p>
          )}
        </div>
        {/* Minimal header with just project switcher + logout */}
        <div className="fixed top-0 left-0 right-0 glass-header border-b border-gray-200 dark:border-gray-700 px-4 h-14 flex items-center justify-between">
          <ProjectSwitcher currentProjectId={selectedProjectId} onSelectProject={handleSelectProject} />
          <div className="flex items-center gap-3">
            {session && (
              <span className="text-sm text-gray-500 dark:text-gray-400">{session.displayName}</span>
            )}
            <ThemeToggle />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8">
        <div className="text-red-600 dark:text-red-400 font-medium">Error: {error}</div>
        <button onClick={reload} className="mt-2 text-blue-600 dark:text-blue-400 hover:underline">Retry</button>
      </div>
    );
  }

  if (!boardState) return null;

  const allDependencies = boardState.dependencies;
  const allStickyNotes = boardState.stickyNotes;
  const allNoteConnections = boardState.noteConnections;

  return (
    <div className="h-screen flex flex-col bg-gray-100 dark:bg-gray-900 transition-colors">
      {/* Mutation error toast */}
      {mutationError ? (
        <div className="fixed top-4 right-4 z-50 bg-red-600 text-white px-4 py-2 rounded-lg shadow-lg text-sm font-medium animate-pulse">
          {mutationError}
        </div>
      ) : null}
      {/* Header — one 56px row on desktop; wraps into identity / search /
          scrollable work-action rows on mobile */}
      <header className="glass-header border-b border-gray-200 dark:border-gray-700 px-3 sm:px-4 py-2 lg:py-0 lg:h-14 flex flex-wrap items-center gap-x-2 gap-y-2 lg:gap-3 shrink-0">
        {/* Identity: project + board (row 1 left on mobile) */}
        <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 lg:flex-none">
          <ProjectSwitcher currentProjectId={selectedProjectId} onSelectProject={handleSelectProject} />
          <div className="hidden lg:block w-px h-6 bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
          <BoardTitle boardState={boardState} isOwner={isOwner} onRename={handleRenameBoard} />
        </div>

        {/* Work actions: desktop second slot · mobile row 3 (scrollable strip) */}
        <div className="order-4 lg:order-2 w-full lg:w-auto flex items-center gap-1.5 overflow-x-auto lg:overflow-visible shrink-0 pb-0.5 lg:pb-0">
          <button
            onClick={handleAddRelease}
            className="h-8 px-3 inline-flex items-center gap-1 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors shadow-sm shrink-0"
          >
            <Icon name="plus" className="w-4 h-4" /> Release
          </button>
          <button
            onClick={handleAddSticky}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors shrink-0"
            title="Add a sticky note anywhere on the board"
          >
            <Icon name="note" className="w-4 h-4" />
          </button>
          {/* Board navigation — releases and sprints, whenever there is
              more than a single visible column to jump between */}
          {(() => {
            const totalSprints = boardState.releases.reduce((n, r) => n + r.sprints.length, 0);
            if (boardState.releases.length <= 1 && totalSprints <= 1) return null;
            return (
              <select
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '__first__' && boardState.releases[0]) scrollToRelease(boardState.releases[0].id);
                  else if (v.startsWith('r:')) scrollToRelease(v.slice(2));
                  else if (v.startsWith('s:')) scrollToSprint(v.slice(2));
                  e.target.value = '';
                }}
                className="h-8 px-2 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-transparent text-gray-500 dark:text-gray-400 outline-none hover:border-blue-500 dark:hover:border-blue-400 cursor-pointer max-w-[112px] lg:max-w-[160px] shrink-0"
                title="Go to release or sprint"
                defaultValue=""
              >
                {boardState.releases.length > 1 ? <option value="__first__">« First</option> : null}
                <option value="" disabled>Go to…</option>
                <optgroup label="Releases">
                  {boardState.releases.map((rel) => (
                    <option key={rel.id} value={`r:${rel.id}`}>{rel.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Sprints">
                  {boardState.releases.flatMap((rel) =>
                    rel.sprints.map((s) => (
                      <option key={s.id} value={`s:${s.id}`}>{rel.name} · {s.name}</option>
                    ))
                  )}
                </optgroup>
              </select>
            );
          })()}
          {/* Theme control joins the mobile strip; hidden on lg+ where it sits in row 1 */}
          <div className="lg:hidden shrink-0 ml-auto pl-1">
            <ThemeToggle />
          </div>
        </div>

        {/* Find + AI: anchored to the work zone (desktop) so the flex
            space becomes a clean split before the account cluster;
            mobile row 2 (full width) */}
        <div className="order-3 lg:order-3 w-full lg:w-auto lg:flex-1 flex items-center gap-2 min-w-0 justify-start">
          <div className="hidden lg:block w-px h-6 bg-gray-200 dark:bg-gray-700 mx-0.5" aria-hidden="true" />
          {session && selectedProjectId ? (
            <SearchBar projectId={selectedProjectId} onJumpToTask={handleJumpToTask} />
          ) : null}
          {session && selectedProjectId && boardState && boardState.releases.length > 0 ? (
            <FilterBar filter={taskFilter} onChange={setTaskFilter} sprints={allSprints.map(s => ({ id: s.id, name: s.name }))} />
          ) : null}
          {session && selectedProjectId ? (
            <button
              onClick={() => setShowAiBreakdown(true)}
              className="h-8 w-8 xl:w-auto xl:px-2.5 inline-flex items-center justify-center xl:justify-start gap-1.5 rounded-lg text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors shrink-0"
              title="Break down a project idea with AI"
            >
              <Icon name="sparkles" className="w-4 h-4" />
              <span className="hidden xl:inline">AI breakdown</span>
            </button>
          ) : null}
        </div>

        {/* Session: desktop right · mobile row 1 right */}
        <div className="order-2 lg:order-4 flex items-center gap-1 shrink-0">
          {saving ? <span className="text-xs text-gray-400 dark:text-gray-500 mr-1 animate-pulse">Saving…</span> : null}
          {session && selectedProjectId ? (
            <div className="hidden lg:block">
              <PresenceBar presence={presence} selfMemberId={session.memberId} />
            </div>
          ) : null}
          {session ? (
            <UserMenu session={session} />
          ) : null}
          <div className="hidden lg:block">
            <ThemeToggle />
          </div>
          <HeaderMenu
            jiraConfigured={jiraConfigured}
            isOwner={!!isOwner}
            hasProject={!!(session && selectedProjectId)}
            onShare={() => setShowShareDialog(true)}
            onActivity={() => setShowActivityLog(true)}
            onJiraSync={() => setShowJiraSync(true)}
            onJiraConfig={() => setShowJiraConfig(true)}
          />
        </div>
      </header>

      {/* Board — Miro-style pannable canvas with dependency + note connectors */}
      <NoteConnectorProvider
        noteConnections={allNoteConnections}
        onCreateConnection={handleCreateNoteConnection}
      >
        <DependencyConnectorProvider
          dependencies={allDependencies}
          onCreateDependency={handleCreateDependency}
          containerRef={boardContainerRef}
          taskTitles={taskTitles}
        >
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEndAndRefresh}
          >
            <PanCanvas className="flex-1" panRef={panRef} jumpTo={jumpPan} onJumped={() => setJumpPan(null)}>
              <div ref={boardContainerRef} className="relative p-4 sm:p-8" onMouseMove={handleMouseMove}>
                <div className="relative flex gap-6 min-h-[400px]">
                  <DependencyLines
                    dependencies={allDependencies}
                    containerRef={boardContainerRef}
                    onDeleteDependency={handleDeleteDependency}
                  />
                  {boardState.releases.length === 0 ? (
                    <div className="flex flex-col items-center justify-center w-full min-h-[400px] text-center">
                      <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
                        <Icon name="package" className="w-8 h-8 text-gray-400 dark:text-gray-500" />
                      </div>
                      <p className="text-base font-semibold text-gray-600 dark:text-gray-300 mb-1">Start your first release</p>
                      <p className="text-sm text-gray-400 dark:text-gray-500 mb-5 max-w-xs">
                        Releases hold sprints, sprints hold tasks. Create one to begin planning.
                      </p>
                      <button
                        onClick={handleAddRelease}
                        className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors shadow-sm"
                      >
                        Create release
                      </button>
                      <button
                        onClick={() => setShowAiBreakdown(true)}
                        className="mt-3 inline-flex items-center gap-1.5 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                      >
                        <Icon name="sparkles" className="w-4 h-4" /> or break down a project idea with AI
                      </button>
                    </div>
                  ) : null}
                  {boardState.releases.map((release) => (
                    <ReleaseBlock
                      key={release.id}
                      release={release}
                      onAddSprint={handleAddSprint}
                      onEditRelease={setEditingRelease}
                      onDeleteRelease={handleDeleteRelease}
                      onAddTask={handleAddTask}
                      onEditTask={setEditingTask}
                      onDeleteTask={handleDeleteTask}
                      onEditSprint={setEditingSprint}
                      onDeleteSprint={handleDeleteSprint}
                      dependencies={allDependencies}
                      onJumpToTask={handleJumpToTask}
                      onSelectTask={setSelectedTask}
                      dimmedTaskIds={dimmedTaskIds}
                      editingByTask={editingByTask}
                      onShowBurndown={(sprintId, sprintName) => setBurndownSprint({ id: sprintId, name: sprintName })}
                      members={projectMembers}
                      onMatchTasks={jiraConfigured ? (task) => setJiraMatcherTask(task) : undefined}
                    />
                  ))}
                </div>

                {/* Note connection lines — share the boardContainerRef so
                    selectors find both sticky notes and target cards. */}
                <NoteConnectionLines
                  connections={allNoteConnections}
                  containerRef={boardContainerRef}
                  onDelete={handleDeleteNoteConnection}
                />

                {/* Realtime remote cursors overlay — fixed-position, outside
                    the pannable area so it never gets clipped or transformed. */}

                {/* Sticky notes layer — sibling of the releases row, inside
                    the same container so they pan together and share coords. */}
                <NoteLayer
                  notes={allStickyNotes}
                  onMove={handleMoveSticky}
                  onTextChange={handleTextChangeSticky}
                  onDelete={handleDeleteSticky}
                  onColorCycle={handleColorCycleSticky}
                />
              </div>
            </PanCanvas>

            {/* CursorOverlay outside PanCanvas — fixed to viewport so
                cursors are never clipped by overflow-hidden containers.
                Receives content-space cursor coords and converts them to
                screen-space using the local pan offset + container origin. */}
            {session && selectedProjectId ? (
              <CursorOverlay cursors={cursors} selfMemberId={session.memberId} containerRef={boardContainerRef} />
            ) : null}

            {/* DragOverlay outside PanCanvas so it's not affected by pan transform */}
            <DragOverlay>
              {activeTask ? <DragOverlayTask task={activeTask} /> : null}
            </DragOverlay>
          </DndContext>
        </DependencyConnectorProvider>
      </NoteConnectorProvider>

      {/* Modals */}
      {editingTask ? (
        <EditTaskModal
          task={editingTask}
          boardState={boardState}
          onSave={handleSaveTask}
          onClose={() => setEditingTask(null)}
        />
      ) : null}
      {editingRelease ? (
        <EditReleaseModal
          release={editingRelease}
          onSave={handleEditRelease}
          onClose={() => setEditingRelease(null)}
        />
      ) : null}
      {editingSprint ? (
        <EditSprintModal
          sprint={editingSprint}
          onSave={handleEditSprint}
          onClose={() => setEditingSprint(null)}
        />
      ) : null}

      {/* Share dialog */}
      {showShareDialog && selectedProjectId ? (
        <ShareDialog
          projectId={selectedProjectId}
          onClose={() => setShowShareDialog(false)}
        />
      ) : null}
      {showActivityLog && selectedProjectId ? (
        <ActivityLogPanel
          projectId={selectedProjectId}
          onClose={() => setShowActivityLog(false)}
        />
      ) : null}
      {selectedTask && selectedProjectId ? (
        <TaskDetailPanel
          task={selectedTask}
          projectId={selectedProjectId}
          members={projectMembers}
          canEdit={userRole === 'owner' || userRole === 'editor'}
          onClose={() => setSelectedTask(null)}
          onUpdated={(updated) => {
            setSelectedTask(updated);
            reload();
          }}
          onEditingChange={(isEditing) => {
            if (sendEditing && selectedTask) {
              sendEditing('task', selectedTask.id);
            }
          }}
        />
      ) : null}
      {burndownSprint ? (
        <BurndownChart
          sprintId={burndownSprint.id}
          sprintName={burndownSprint.name}
          onClose={() => setBurndownSprint(null)}
        />
      ) : null}
      {showAiBreakdown && selectedProjectId ? (
        <AIBreakdownDialog
          projectId={selectedProjectId}
          sprints={allSprints.map((s) => ({ id: s.id, name: s.name }))}
          defaultSprintId={allSprints[0]?.id ?? null}
          onClose={() => setShowAiBreakdown(false)}
          onCreated={() => reload()}
        />
      ) : null}

      {/* Jira config dialog (owner only) */}
      {showJiraConfig && selectedProjectId ? (
        <JiraConfigDialog
          projectId={selectedProjectId}
          isOpen={showJiraConfig}
          onClose={() => setShowJiraConfig(false)}
          onSaved={() => {
            setJiraConfigured(true);
            reload();
          }}
        />
      ) : null}

      {/* Jira sync panel */}
      {showJiraSync && selectedProjectId ? (
        <JiraSyncPanel
          projectId={selectedProjectId}
          isOpen={showJiraSync}
          onClose={() => setShowJiraSync(false)}
        />
      ) : null}

      {/* Jira task matcher */}
      {jiraMatcherTask && selectedProjectId ? (
        <JiraTaskMatcher
          projectId={selectedProjectId}
          taskId={jiraMatcherTask.id}
          taskTitle={jiraMatcherTask.title}
          isOpen={!!jiraMatcherTask}
          onClose={() => setJiraMatcherTask(null)}
          onLinked={() => reload()}
        />
      ) : null}
    </div>
  );
}

/** Renders sticky notes and wires the connector handle to the provider. */
function NoteLayer({
  notes,
  onMove,
  onTextChange,
  onDelete,
  onColorCycle,
}: {
  notes: StickyNoteModel[];
  onMove: (id: string, x: number, y: number) => void;
  onTextChange: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onColorCycle: (id: string) => void;
}) {
  const { startConnection } = useNoteConnector();
  return (
    <>
      {notes.map((note) => (
        <StickyNote
          key={note.id}
          note={note}
          onMove={onMove}
          onTextChange={onTextChange}
          onDelete={onDelete}
          onColorCycle={onColorCycle}
          onConnectionDragStart={startConnection}
        />
      ))}
    </>
  );
}

/** Lightweight task card for the drag overlay (no sortable hooks) */
function DragOverlayTask({ task }: { task: Task }) {
  return (
    <div
      className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-3 border-l-4"
      style={{ borderLeftColor: task.color }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-gray-800 dark:text-gray-100">{task.title}</span>
        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded">
          {task.estimate > 0 ? `${task.estimate}pt` : '—'}
        </span>
      </div>
    </div>
  );
}
