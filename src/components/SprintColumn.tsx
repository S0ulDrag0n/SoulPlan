'use client';

import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import SortableTaskCard from './SortableTaskCard';
import { Icon } from './Icon';
import type { Dependency, Sprint, SprintWithTasks, Task, ProjectMember } from '@/lib/types';

interface SprintColumnProps {
  sprint: SprintWithTasks;
  tasks: Task[];
  dependencies: Dependency[];
  onAddTask: (sprintId: string) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (id: string) => void;
  onEditSprint: (sprint: Sprint) => void;
  onDeleteSprint: (id: string) => void;
  onJumpToTask?: (taskId: string) => void;
  onSelectTask?: (task: Task) => void;
  dimmedTaskIds?: Set<string> | null;
  editingByTask?: Map<string, string> | null;
  onShowBurndown?: (sprintId: string, sprintName: string) => void;
  members?: ProjectMember[];
  onMatchTasks?: (task: Task) => void;
}

export default function SprintColumn({
  sprint, tasks, dependencies, onAddTask, onEditTask, onDeleteTask,
  onEditSprint, onDeleteSprint, onJumpToTask, onSelectTask, dimmedTaskIds, editingByTask, onShowBurndown, members, onMatchTasks,
}: SprintColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: sprint.id,
    data: { type: 'sprint', sprint },
  });

  const dateRange = [sprint.startDate, sprint.endDate].filter(Boolean).join(' \u2192 ');
  const usedCapacity = tasks.reduce((sum, t) => sum + (t.estimate || 0), 0);
  const capacityRatio = sprint.capacity > 0 ? Math.min(1, usedCapacity / sprint.capacity) : 0;
  const doneCount = tasks.filter(t => t.status === 'done').length;
  const progressRatio = tasks.length > 0 ? doneCount / tasks.length : 0;

  // Accent color based on sprint progress
  const accentColor = progressRatio > 0.75 ? '#22c55e' : progressRatio > 0.25 ? '#3b82f6' : '#9ca3af';

  const taskIds = tasks.map(t => t.id);

  // Build assignee name lookup
  const memberMap = new Map<string, string>();
  if (members) {
    for (const m of members) {
      memberMap.set(m.memberId, m.memberType === 'user' ? `User (${m.role})` : `Guest (${m.role})`);
    }
  }

  // ─── Waterfall cascade ────────────────────────────────────
  // When a sprint has dependencies between its own tasks, stagger each card
  // a step further right (capped) than the one above it. The staircase opens
  // a diagonal lane on the left through which dep lines fall — no crossings,
  // no crowded gutters. Sprints without internal deps stay flat.
  //
  // The column itself grows by the indent budget, so cards keep their full
  // width all the way down instead of getting narrower toward the bottom.
  const taskIdsSet = new Set(taskIds);
  const internalDepCount = dependencies.filter(
    (d) => taskIdsSet.has(d.fromTaskId) && taskIdsSet.has(d.toTaskId)
  ).length;
  const cascade = internalDepCount > 0 && tasks.length > 1;
  const CASCADE_MAX_INDENT = 24;
  const indentFor = (index: number) => (cascade ? Math.min(index * 8, CASCADE_MAX_INDENT) : 0);

  return (
    <div
      ref={setNodeRef}
      data-sprint-id={sprint.id}
      className={`flex flex-col rounded-2xl border transition-colors ${
        isOver
          ? 'border-blue-400 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-900/20'
          : 'border-black/[0.06] dark:border-white/[0.06] bg-gray-100/60 dark:bg-gray-800/40'
      }`}
      style={{
        borderLeft: `4px solid ${accentColor}`,
        // A cascaded column takes a fixed, wider width so cards keep their
        // full body all the way down (shrink-to-fit would otherwise pinch
        // the lowest cards by the indent budget).
        ...(cascade
          ? { width: 280 + CASCADE_MAX_INDENT }
          : { minWidth: 220, maxWidth: 280 }),
      }}
    >
      {/* Sprint header */}
      <div className="px-3 py-2.5 border-b border-black/[0.05] dark:border-white/[0.05] bg-white dark:bg-gray-800 rounded-t-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-gray-700 dark:text-gray-200 truncate">{sprint.name}</h3>
          <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded shrink-0">
            {usedCapacity}/{sprint.capacity} {sprint.capacityUnit}
          </span>
        </div>

        {/* Capacity progress bar */}
        <div className="h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full mt-1 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${capacityRatio * 100}%`,
              backgroundColor: capacityRatio > 1 ? '#ef4444' : accentColor,
            }}
          />
        </div>

        <div className="flex items-center gap-2 mt-1.5">
          {dateRange ? <div className="text-xs text-gray-400 dark:text-gray-500 truncate">{dateRange}</div> : null}
          <div className="flex items-center gap-0.5 ml-auto">
            <button
              onClick={() => onAddTask(sprint.id)}
              className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/40 transition-colors"
              title="Add task"
            >
              <Icon name="plus" className="w-3.5 h-3.5" />
            </button>
            {onShowBurndown ? (
              <button
                onClick={() => onShowBurndown(sprint.id, sprint.name)}
                className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/40 transition-colors"
                title="Burndown chart"
              >
                <Icon name="chart" className="w-3.5 h-3.5" />
              </button>
            ) : null}
            <button
              onClick={() => onEditSprint(sprint)}
              className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/40 transition-colors"
              title="Edit sprint"
            >
              <Icon name="edit" className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onDeleteSprint(sprint.id)}
              className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/40 transition-colors"
              title="Delete sprint"
            >
              <Icon name="trash" className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {sprint.notes && (
          <div className="text-xs text-gray-500 dark:text-gray-400 italic mt-0.5 line-clamp-2">{sprint.notes}</div>
        )}
      </div>

      {/* Sortable tasks */}
      <div className="flex-1 px-3 py-2 min-h-[80px]">
        <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
          {tasks.map((task, index) => {
            const blockingDeps = dependencies.filter(d => d.fromTaskId === task.id);
            const blockedByDeps = dependencies.filter(d => d.toTaskId === task.id);
            return (
              <SortableTaskCard
                key={task.id}
                task={task}
                blockingDeps={blockingDeps}
                blockedByDeps={blockedByDeps}
                onEdit={onEditTask}
                onDelete={onDeleteTask}
                onJumpToTask={onJumpToTask}
                onSelect={onSelectTask}
                dimmed={dimmedTaskIds?.has(task.id) ?? false}
                editingBy={editingByTask?.get(task.id) ?? null}
                assigneeName={task.assigneeId ? memberMap.get(task.assigneeId) ?? null : null}
                onMatch={onMatchTasks}
                indent={indentFor(index)}
              />
            );
          })}
        </SortableContext>
      </div>

      {/* Dashed add-task card at bottom */}
      <button
        onClick={() => onAddTask(sprint.id)}
        className="mx-3 mb-3 py-2 border border-dashed border-gray-300 dark:border-gray-600 rounded-xl text-gray-400 dark:text-gray-500 hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-white/60 dark:hover:bg-gray-800/60 transition-colors text-sm font-medium inline-flex items-center gap-1 justify-center"
      >
        <Icon name="plus" className="w-4 h-4" /> Task
      </button>
    </div>
  );
}
