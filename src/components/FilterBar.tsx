'use client';

import { useState } from 'react';
import type { TaskFilter } from '@/lib/types';
import { Icon } from './Icon';

interface FilterBarProps {
  filter: TaskFilter | null;
  onChange: (filter: TaskFilter | null) => void;
  sprints: { id: string; name: string }[];
}

const STATUS_OPTIONS: { value: 'todo' | 'in-progress' | 'done'; label: string }[] = [
  { value: 'todo', label: 'To Do' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
];

export default function FilterBar({ filter, onChange, sprints }: FilterBarProps) {
  const [open, setOpen] = useState(false);

  const activeCount = filter
    ? [!!filter.status, !!filter.sprintId, filter.hasJira === true].filter(Boolean).length
    : 0;

  const update = (patch: Partial<TaskFilter>) => {
    const next = { ...(filter ?? {}), ...patch };
    // Remove null-ish values to keep the filter object clean
    const cleaned: TaskFilter = {};
    if (next.status) cleaned.status = next.status;
    if (next.sprintId) cleaned.sprintId = next.sprintId;
    if (next.hasJira !== undefined) cleaned.hasJira = next.hasJira;
    onChange(Object.keys(cleaned).length > 0 ? cleaned : null);
  };

  return (
    <div className="relative shrink-0">
      {/* Trigger: funnel with an active-filter count badge */}
      <button
        onClick={() => setOpen(!open)}
        className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-blue-600 dark:hover:text-blue-400 transition-colors relative"
        title="Filter tasks"
      >
        <Icon name="filter" className="w-4 h-4" />
        {activeCount > 0 ? (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold inline-flex items-center justify-center">
            {activeCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <>
          {/* Click-outside catcher — transient, board panning resumes when closed */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-50 w-64 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl p-4 space-y-3">
            <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Filter tasks</p>
            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Status</label>
              <select
                value={filter?.status ?? ''}
                onChange={(e) => update({ status: (e.target.value || undefined) as TaskFilter['status'] })}
                className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="">All statuses</option>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Sprint</label>
              <select
                value={filter?.sprintId ?? ''}
                onChange={(e) => update({ sprintId: e.target.value || undefined })}
                className="w-full px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="">All sprints</option>
                {sprints.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <button
              onClick={() => update({ hasJira: filter?.hasJira ? undefined : true })}
              className={`w-full px-2.5 py-1.5 text-sm rounded-lg border transition-colors ${
                filter?.hasJira
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                  : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-blue-500 dark:hover:border-blue-400'
              }`}
              title="Show only tasks linked to Jira"
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon name="link" className="w-3.5 h-3.5" /> Jira only
              </span>
            </button>
            <div className="flex justify-end pt-1">
              {filter ? (
                <button
                  onClick={() => { onChange(null); }}
                  className="text-xs text-gray-500 dark:text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                >
                  <span className="inline-flex items-center gap-1">
                    <Icon name="close" className="w-3 h-3" /> Clear all
                  </span>
                </button>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
