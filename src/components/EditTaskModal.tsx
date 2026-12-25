'use client';

import { useState } from 'react';
import type { BoardState, Dependency, Task, TaskStatus } from '@/lib/types';
import * as api from '@/lib/api';
import { Icon } from './Icon';

interface EditTaskModalProps {
  task: Task;
  boardState: BoardState;
  onSave: (task: Task) => void;
  onClose: () => void;
}

export default function EditTaskModal({ task, boardState, onSave, onClose }: EditTaskModalProps) {
  const [form, setForm] = useState<Task>(task);
  const [depFromId, setDepFromId] = useState('');
  const [depToId, setDepToId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Get all tasks across the board for dependency selection
  const allTasks = boardState.releases.flatMap(r => r.sprints.flatMap(s => s.tasks));
  const otherTasks = allTasks.filter(t => t.id !== task.id);

  // Dependencies involving this task
  const blockingDeps = boardState.dependencies.filter(d => d.fromTaskId === task.id);
  const blockedByDeps = boardState.dependencies.filter(d => d.toTaskId === task.id);

  const handleAddDependency = async () => {
    if (!depToId) return;
    setSaving(true);
    setError(null);
    try {
      await api.createDependency(task.id, depToId);
      setDepToId('');
      // Trigger board refresh via parent
      onSave(form);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add dependency');
    } finally {
      setSaving(false);
    }
  };

  const handleAddBlockedBy = async () => {
    if (!depFromId) return;
    setSaving(true);
    setError(null);
    try {
      await api.createDependency(depFromId, task.id);
      setDepFromId('');
      onSave(form);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add blocked-by dependency');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveDependency = async (depId: string) => {
    setSaving(true);
    setError(null);
    try {
      await api.deleteDependency(depId);
      onSave(form);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove dependency');
    } finally {
      setSaving(false);
    }
  };

  // Helper to get task title by id
  const taskTitle = (id: string) => {
    const t = allTasks.find(t => t.id === id);
    return t ? t.title : id.slice(0, 8);
  };

  return (
    <div className="fixed inset-0 bg-black/40 dark:bg-black/60 flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] p-5 w-[calc(100vw-1.5rem)] max-w-[500px] max-h-[90vh] overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-bold mb-4 text-gray-900 dark:text-gray-100">Edit Task</h3>
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Title</label>
            <input
              className="w-full border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 mt-1 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Estimate (points)</label>
              <input
                type="number"
                className="w-full border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 mt-1 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                value={form.estimate}
                onChange={(e) => setForm({ ...form, estimate: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Color</label>
              <input
                type="color"
                className="w-full h-[38px] border border-gray-300 dark:border-gray-600 rounded-lg mt-1 cursor-pointer bg-white dark:bg-gray-700"
                value={form.color}
                onChange={(e) => setForm({ ...form, color: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Status</label>
            <div className="flex gap-2 mt-1">
              {([['todo', 'To Do', '#6b7280'], ['in-progress', 'In Progress', '#3b82f6'], ['done', 'Done', '#22c55e']] as const).map(([value, label, color]) => (
                <button
                  key={value}
                  onClick={() => setForm({ ...form, status: value })}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    form.status === value
                      ? 'bg-gray-100 dark:bg-gray-700 ring-1 ring-gray-300 dark:ring-gray-500'
                      : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Kind</label>
            <div className="flex gap-2 mt-1">
              {([['task', 'Work task'], ['spike', 'Spike — investigate an unknown']] as const).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setForm({ ...form, kind: value })}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    form.kind === value
                      ? 'bg-gray-100 dark:bg-gray-700 ring-1 ring-gray-300 dark:ring-gray-500'
                      : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'
                  }`}
                >
                  <Icon name={value === 'spike' ? 'flask' : 'list-plus'} className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="edit-task-critical"
              checked={form.isCritical}
              onChange={(e) => setForm({ ...form, isCritical: e.target.checked })}
            />
            <label htmlFor="edit-task-critical" className="text-sm text-gray-600 dark:text-gray-400 cursor-pointer inline-flex items-center gap-1.5">
              <Icon name="bolt" className="w-3.5 h-3.5 text-red-500" strokeWidth={2.5} /> Critical — highlight as priority
            </label>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Description</label>
            <textarea
              className="w-full border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 mt-1 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"
              rows={3}
              value={form.description ?? ''}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          {/* ─── Dependencies section ──────────────────────── */}
          <div className="border-t border-gray-200 dark:border-gray-700 pt-3">
            <h4 className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">Dependencies</h4>

            {/* Blocked by (others block this task) */}
            {blockedByDeps.length > 0 && (
              <div className="mb-2">
                <span className="text-xs text-gray-500 dark:text-gray-400">Blocked by:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {blockedByDeps.map(dep => (
                    <span key={dep.id} className="inline-flex items-center gap-1 text-xs bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 px-2 py-0.5 rounded-full">
                      {taskTitle(dep.fromTaskId)}
                      <button
                        onClick={() => handleRemoveDependency(dep.id)}
                        className="text-orange-400 dark:text-orange-500 hover:text-orange-600 dark:hover:text-orange-200 ml-0.5 inline-flex"
                        title="Remove dependency"
                      ><Icon name="close" className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Blocking (this task blocks others) */}
            {blockingDeps.length > 0 && (
              <div className="mb-2">
                <span className="text-xs text-gray-500 dark:text-gray-400">Blocks:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {blockingDeps.map(dep => (
                    <span key={dep.id} className="inline-flex items-center gap-1 text-xs bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full">
                      {taskTitle(dep.toTaskId)}
                      <button
                        onClick={() => handleRemoveDependency(dep.id)}
                        className="text-blue-400 dark:text-blue-500 hover:text-blue-600 dark:hover:text-blue-200 ml-0.5 inline-flex"
                        title="Remove dependency"
                      ><Icon name="close" className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {blockedByDeps.length === 0 && blockingDeps.length === 0 && (
              <p className="text-xs text-gray-400 dark:text-gray-500 mb-2">No dependencies</p>
            )}

            {/* Add new: "This task blocks..." */}
            <div className="flex items-center gap-2 mt-2">
              <label className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">Blocks →</label>
              <select
                className="flex-1 border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500"
                value={depToId}
                onChange={(e) => setDepToId(e.target.value)}
              >
                <option value="">Select task...</option>
                {otherTasks.map(t => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
              <button
                onClick={handleAddDependency}
                disabled={!depToId || saving}
                className="px-3 py-1.5 text-sm bg-blue-600 dark:bg-blue-500 text-white rounded-lg hover:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-50 transition-colors"
              >
                Add
              </button>
            </div>

            {/* Add new: "This task is blocked by..." */}
            <div className="flex items-center gap-2 mt-2">
              <label className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">← Blocked by</label>
              <select
                className="flex-1 border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500"
                value={depFromId}
                onChange={(e) => setDepFromId(e.target.value)}
              >
                <option value="">Select task...</option>
                {otherTasks.map(t => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
              <button
                onClick={handleAddBlockedBy}
                disabled={!depFromId || saving}
                className="px-3 py-1.5 text-sm bg-orange-600 dark:bg-orange-500 text-white rounded-lg hover:bg-orange-700 dark:hover:bg-orange-600 disabled:opacity-50 transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        </div>
        {error && (
          <p className="text-sm text-red-600 dark:text-red-400 mt-2">{error}</p>
        )}
        <div className="flex gap-2 mt-5 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">Cancel</button>
          <button onClick={() => onSave(form)} className="px-4 py-2 text-sm bg-blue-600 dark:bg-blue-500 text-white rounded-lg hover:bg-blue-700 dark:hover:bg-blue-600 transition-colors shadow-sm">Save</button>
        </div>
      </div>
    </div>
  );
}