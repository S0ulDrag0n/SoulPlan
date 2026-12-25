'use client';

import { useRef, useCallback } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Dependency, Task } from '@/lib/types';
import { useDependencyConnector } from './DependencyConnector';
import { Icon } from './Icon';
import { JiraBadge } from './JiraBadge';

interface SortableTaskCardProps {
  task: Task;
  blockingDeps?: Dependency[];
  blockedByDeps?: Dependency[];
  onEdit: (task: Task) => void;
  onDelete: (id: string) => void;
  onJumpToTask?: (taskId: string) => void;
  onSelect?: (task: Task) => void;
  dimmed?: boolean;
  editingBy?: string | null;
  assigneeName?: string | null;
  onMatch?: (task: Task) => void;
  /** Waterfall cascade: horizontal offset from the column's left edge. */
  indent?: number;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function colorFromString(str: string): string {
  const colors = ['#ef4444', '#f59e0b', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
}

export default function SortableTaskCard({
  task, blockingDeps = [], blockedByDeps = [], onEdit, onDelete, onJumpToTask, onSelect,
  dimmed = false, editingBy = null, assigneeName = null, onMatch, indent = 0,
}: SortableTaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, data: { type: 'task', task } });
  const { connectionMode, hoveredTaskId, invalidHover, startConnection, taskTitle } = useDependencyConnector();
  const connectorRef = useRef<HTMLButtonElement>(null);

  const isSource = connectionMode?.sourceTaskId === task.id;
  const isDropTarget = !!connectionMode && hoveredTaskId === task.id && !isSource;
  // While linking: cards that aren't the source or the live target recede,
  // keeping the eye on what's being connected.
  const recede = !!connectionMode && !isSource && !isDropTarget;
  const invalidTarget = isDropTarget && !!invalidHover;

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: isDragging ? 'none' : transition,
    opacity: isDragging ? 0 : dimmed ? 0.3 : recede ? 0.35 : 1,
    filter: recede ? 'saturate(0.6)' : undefined,
    marginLeft: indent,
  };

  const cardRing = isSource
    ? ' ring-2 ring-blue-400 dark:ring-blue-500 ring-offset-1 shadow-lg'
    : isDropTarget
    ? invalidTarget
      ? ' ring-2 ring-red-400 dark:ring-red-500 ring-offset-1'
      : ' ring-2 ring-green-400 dark:ring-green-500 ring-offset-1'
    : '';

  const handleConnectorPointerDown = useCallback((e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    if (connectorRef.current) startConnection(task.id, connectorRef.current);
  }, [task.id, startConnection]);

  const assigneeColor = assigneeName ? colorFromString(assigneeName) : null;

  return (
    <div ref={setNodeRef} data-task-id={task.id} style={style} onClick={() => onSelect?.(task)}
      className={`group relative overflow-hidden bg-white dark:bg-gray-800 rounded-xl border border-black/[0.06] dark:border-white/[0.07] shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-black/20 mb-2 hover:shadow-[0_4px_14px_rgba(15,23,42,0.08)] dark:hover:shadow-black/40 hover:border-blue-300/70 dark:hover:border-blue-500/40 hover-lift transition-all cursor-pointer${cardRing}${isDropTarget ? invalidTarget ? ' cursor-not-allowed' : '' : ''}`}>
      {/* Slim task-color accent */}
      <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ backgroundColor: task.color }} />

      <div className="pl-2 pr-2 pt-2.5 pb-1.5">
        {/* Title + estimate — the drag handle */}
        <div {...attributes} {...listeners} className="flex items-start justify-between gap-2 pl-1 pr-1 cursor-grab active:cursor-grabbing touch-none">
          <span className={`text-[13px] font-medium leading-snug flex-1 break-words ${task.status === 'done' ? 'line-through text-gray-400 dark:text-gray-500' : 'text-gray-800 dark:text-gray-100'}`}>{task.title}</span>
          <span className="shrink-0 mt-px text-[11px] font-semibold tabular-nums text-gray-500 dark:text-gray-400 bg-gray-100/80 dark:bg-white/[0.06] px-1.5 py-0.5 rounded-md">
            {task.estimate > 0 ? `${task.estimate}pt` : '\u2014'}
          </span>
        </div>

        {/* Quiet meta line: status, kind, priority, assignee */}
        <div className="flex items-center gap-2 mt-1.5 pl-1 flex-wrap">
          {task.status === 'done' ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-green-600 dark:text-green-400">
              <Icon name="circle-check" className="w-3.5 h-3.5" /> Done
            </span>
          ) : task.status === 'in-progress' ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400">
              <Icon name="circle-half" className="w-3.5 h-3.5" /> In progress
            </span>
          ) : null}
          {task.kind === 'spike' ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-300">
              <Icon name="flask" className="w-3 h-3" /> Spike
            </span>
          ) : null}
          {task.isCritical ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-red-500/10 text-red-600 dark:text-red-400">
              <Icon name="bolt" className="w-3 h-3" strokeWidth={2.5} /> Critical
            </span>
          ) : null}
          {assigneeName && assigneeColor ? (
            <span className="ml-auto w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white shrink-0 ring-2 ring-white dark:ring-gray-800" style={{ backgroundColor: assigneeColor }} title={assigneeName}>{getInitials(assigneeName)}</span>
          ) : null}
        </div>

        {editingBy ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-600 dark:text-blue-400 mt-1.5 pl-1" title={`${editingBy} is editing this task`}>
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" /> {editingBy} {'editing\u2026'}
          </span>
        ) : null}

        {/* Dependency relations */}
        {(blockingDeps.length > 0 || blockedByDeps.length > 0) ? (
          <div className="flex flex-wrap gap-1 mt-1.5 pl-1">
            {blockedByDeps.map((dep) => {
              const depTitle = taskTitle(dep.fromTaskId);
              return (
                <button key={dep.id} onClick={(e) => { e.stopPropagation(); onJumpToTask?.(dep.fromTaskId); }} className="inline-flex items-center gap-0.5 text-[10px] font-medium leading-tight px-1.5 py-0.5 rounded-md bg-orange-500/10 text-orange-600 dark:text-orange-300 hover:bg-orange-500/20 transition-colors" title={depTitle ? `Blocked by: ${depTitle} — click to jump` : 'Blocked by a task — click to jump'}>
                  <Icon name="arrow-down-left" className="w-2.5 h-2.5" /> blocked
                </button>
              );
            })}
            {blockingDeps.map((dep) => {
              const depTitle = taskTitle(dep.toTaskId);
              return (
                <button key={dep.id} onClick={(e) => { e.stopPropagation(); onJumpToTask?.(dep.toTaskId); }} className="inline-flex items-center gap-0.5 text-[10px] font-medium leading-tight px-1.5 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-300 hover:bg-blue-500/20 transition-colors" title={depTitle ? `Blocks: ${depTitle} — click to jump` : 'Blocks a task — click to jump'}>
                  <Icon name="arrow-up-right" className="w-2.5 h-2.5" /> blocks
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Actions — quiet until hover/focus */}
        <div className="flex items-center justify-between mt-1 pl-1">
          <div className="flex items-center gap-0.5 opacity-40 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              onClick={(e) => { e.stopPropagation(); onEdit(task); }}
              className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-blue-500/10 transition-colors"
              title="Edit task"
            >
              <Icon name="edit" className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); if (confirm('Delete this task?')) onDelete(task.id); }}
              className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Delete task"
            >
              <Icon name="trash" className="w-3.5 h-3.5" />
            </button>
            {onMatch && !task.jiraIssueKey ? (
              <button
                onClick={(e) => { e.stopPropagation(); onMatch(task); }}
                className="w-6 h-6 inline-flex items-center justify-center rounded-md text-indigo-400 dark:text-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-500/10 transition-colors"
                title="Link to Jira issue"
              >
                <span className="text-[9px] font-bold">JR</span>
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-0.5">
            {task.jiraIssueKey ? <JiraBadge issueKey={task.jiraIssueKey} status={task.jiraStatus} /> : null}
            <button ref={connectorRef} onPointerDown={handleConnectorPointerDown} onClick={(e) => e.stopPropagation()} className={`w-6 h-6 inline-flex items-center justify-center rounded-md transition-all cursor-crosshair hover:scale-110 ${
              isSource
                ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 animate-pulse shadow-sm'
                : 'text-gray-400/70 dark:text-gray-500 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-blue-500/10'
            }`} title="Drag to another task to create a dependency">
              <Icon name="link" className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
