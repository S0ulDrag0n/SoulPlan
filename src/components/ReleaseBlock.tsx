'use client';

import SprintColumn from './SprintColumn';
import { Icon } from './Icon';
import type { Dependency, Release, ReleaseWithSprints, ProjectMember, Task } from '@/lib/types';

interface ReleaseBlockProps {
  release: ReleaseWithSprints;
  onAddSprint: (releaseId: string) => void;
  onEditRelease: (release: Release) => void;
  onDeleteRelease: (id: string) => void;
  onAddTask: (sprintId: string) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (id: string) => void;
  onEditSprint: (sprint: import('@/lib/types').Sprint) => void;
  onDeleteSprint: (id: string) => void;
  dependencies: Dependency[];
  onJumpToTask?: (taskId: string) => void;
  onSelectTask?: (task: import('@/lib/types').Task) => void;
  dimmedTaskIds?: Set<string> | null;
  editingByTask?: Map<string, string> | null;
  onShowBurndown?: (sprintId: string, sprintName: string) => void;
  members?: ProjectMember[];
  onMatchTasks?: (task: Task) => void;
}

export default function ReleaseBlock({
  release, onAddSprint, onEditRelease, onDeleteRelease,
  onAddTask, onEditTask, onDeleteTask, onEditSprint, onDeleteSprint,
  dependencies, onJumpToTask, onSelectTask, dimmedTaskIds, editingByTask, onShowBurndown, members, onMatchTasks,
}: ReleaseBlockProps) {
  const targetDate = release.targetDate ? new Date(release.targetDate).toLocaleDateString() : null;

  return (
    <div className="flex flex-col min-w-[280px]" data-release-id={release.id}>
      <div className="mb-3 px-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100">{release.name}</h2>
          <div className="flex items-center gap-1 shrink-0">
            <button onClick={() => onEditRelease(release)} className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/40 transition-colors" title="Edit release">
              <Icon name="edit" className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => onDeleteRelease(release.id)} className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/40 transition-colors" title="Delete release">
              <Icon name="trash" className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {targetDate && (
          <div className="inline-flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 mt-0.5">
            <Icon name="calendar" className="w-3 h-3" /> {targetDate}
          </div>
        )}
        {release.notes && <div className="text-xs text-gray-500 dark:text-gray-400 italic mt-0.5 line-clamp-2">{release.notes}</div>}
      </div>
      <div className="flex gap-4 overflow-x-auto pb-2">
        {release.sprints.map((sprint) => (
          <SprintColumn key={sprint.id} sprint={sprint} tasks={sprint.tasks} dependencies={dependencies}
            onAddTask={onAddTask} onEditTask={onEditTask} onDeleteTask={onDeleteTask}
            onEditSprint={onEditSprint} onDeleteSprint={onDeleteSprint}
            onJumpToTask={onJumpToTask} onSelectTask={onSelectTask}
            dimmedTaskIds={dimmedTaskIds} editingByTask={editingByTask}
            onShowBurndown={onShowBurndown} members={members} onMatchTasks={onMatchTasks} />
        ))}
        {release.sprints.length === 0 ? (
          <div className="min-w-[220px] max-w-[280px] h-[120px] rounded-2xl border border-dashed border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500 inline-flex items-center justify-center text-xs shrink-0">
            No sprints yet
          </div>
        ) : null}
        <button onClick={() => onAddSprint(release.id)} className="min-w-[220px] max-w-[280px] h-[120px] border border-dashed border-gray-300 dark:border-gray-600 rounded-2xl text-gray-400 dark:text-gray-500 hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-white/50 dark:hover:bg-gray-800/40 transition-colors inline-flex items-center justify-center gap-1.5 text-sm font-medium shrink-0">
          <Icon name="plus" className="w-4 h-4" /> Sprint
        </button>
      </div>
    </div>
  );
}
