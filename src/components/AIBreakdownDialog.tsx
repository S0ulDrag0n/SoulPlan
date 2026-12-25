'use client';

import { useState, useEffect, useCallback } from 'react';
import type { BreakdownTask, TaskKind } from '@/lib/types';
import * as api from '@/lib/api';
import { Icon } from './Icon';

interface AIBreakdownDialogProps {
  projectId: string;
  sprints: { id: string; name: string }[];
  defaultSprintId?: string | null;
  onClose: () => void;
  onCreated: (count: number) => void;
}

type Draft = BreakdownTask & { key: string; included: boolean };

let draftKey = 0;

export default function AIBreakdownDialog({
  projectId, sprints, defaultSprintId, onClose, onCreated,
}: AIBreakdownDialogProps) {
  const [step, setStep] = useState<'idea' | 'review'>('idea');
  const [idea, setIdea] = useState('');
  const [context, setContext] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [sprintId, setSprintId] = useState(defaultSprintId ?? sprints[0]?.id ?? '');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [instruction, setInstruction] = useState('');
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState<string | null>(null);

  // ESC closes (unless a create or refine is in flight)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !generating && !creating && !refining) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [generating, creating, refining, onClose]);

  const handleGenerate = useCallback(async () => {
    if (!idea.trim() || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await api.breakdownIdea(projectId, { idea, context: context.trim() || undefined });
      setDrafts(res.tasks.map((t) => ({ ...t, key: `d${++draftKey}`, included: true })));
      setStep('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Breakdown failed');
    } finally {
      setGenerating(false);
    }
  }, [idea, context, projectId, generating]);

  const updateDraft = (key: string, patch: Partial<Draft>) => {
    setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  };

  const included = drafts.filter((d) => d.included);
  const spikeCount = included.filter((d) => d.kind === 'spike').length;

  // Ask AI to revise the preview list (add more, split, remove, retype…).
  // The current drafts (including manual edits) are sent as the baseline;
  // the returned list replaces the preview, but kept items retain their
  // include/uncheck state.
  const handleRefine = useCallback(async (text: string) => {
    const req = text.trim();
    if (!req || refining) return;
    setRefining(true);
    setRefineError(null);
    setCreateError(null);
    try {
      const res = await api.breakdownIdea(projectId, {
        idea,
        context: context.trim() || undefined,
        existing: drafts.map(({ key: _k, included: _i, ...t }) => t),
        instruction: req,
      });
      setDrafts((prev) => {
        const prevByTitle = new Map(prev.map((d) => [d.title.trim().toLowerCase(), d]));
        return res.tasks.map((t) => {
          const match = prevByTitle.get(t.title.trim().toLowerCase());
          return { ...t, key: match?.key ?? `d${++draftKey}`, included: match ? match.included : true };
        });
      });
      setInstruction('');
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : 'Could not revise the list');
    } finally {
      setRefining(false);
    }
  }, [idea, context, drafts, projectId, refining]);

  const handleCreate = async () => {
    if (creating || included.length === 0 || !sprintId) return;
    setCreating(true);
    setCreateError(null);
    let created = 0;
    const failures: string[] = [];
    for (const d of included) {
      try {
        await api.createTask({
          sprintId,
          title: d.title.trim() || 'Untitled task',
          description: d.description.trim() || null,
          estimate: d.estimate,
          kind: d.kind,
          color: d.kind === 'spike' ? '#8b5cf6' : '#6366f1',
          priority: 'medium',
          projectId,
        } as Parameters<typeof api.createTask>[0]);
        created++;
      } catch (err) {
        failures.push(err instanceof Error ? err.message : 'failed');
      }
    }
    setCreating(false);
    if (created > 0) onCreated(created);
    if (failures.length > 0) {
      setCreateError(`${failures.length} task(s) failed to save: ${failures[0]}`);
      if (created === 0) return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] flex items-center justify-center z-50 animate-fade-in" onClick={() => { if (!generating && !creating) onClose(); }}>
      <div
        className="bg-white dark:bg-gray-800 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] shadow-2xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 inline-flex items-center justify-center">
              <Icon name="sparkles" className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100">AI task breakdown</h3>
              <p className="text-xs text-gray-400 dark:text-gray-500">Describe an idea — preview, edit, and refine tasks &amp; spikes before adding.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={generating || creating}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors disabled:opacity-40"
            title="Close"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        {step === 'idea' ? (
          <>
            <div className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Project idea</label>
                <textarea
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                  rows={4}
                  autoFocus
                  placeholder="e.g. A team habit tracker with shared streaks, reminders and a weekly review dashboard…"
                  className="w-full mt-1.5 border border-gray-300 dark:border-gray-600 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">Context (optional)</label>
                <textarea
                  value={context}
                  onChange={(e) => setContext(e.target.value)}
                  rows={2}
                  placeholder="Tech stack, constraints, deadline, links…"
                  className="w-full mt-1.5 border border-gray-300 dark:border-gray-600 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"
                />
              </div>
              {sprints.length === 0 ? (
                <div className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200/60 dark:border-amber-800/40 rounded-xl px-3 py-2.5">
                  <Icon name="triangle-alert" className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>You need at least one sprint to add tasks to. Create a release and a sprint first.</span>
                </div>
              ) : null}
              {error ? (
                <div className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20 border border-red-200/60 dark:border-red-800/40 rounded-xl px-3 py-2.5">
                  <Icon name="triangle-alert" className="w-4 h-4 mt-0.5 shrink-0" />
                  <span className="break-words">{error}</span>
                </div>
              ) : null}
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-gray-200 dark:border-gray-700 shrink-0">
              <button onClick={onClose} disabled={generating} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-40">
                Cancel
              </button>
              <button
                onClick={handleGenerate}
                disabled={generating || idea.trim().length < 3 || sprints.length === 0}
                className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white rounded-lg transition-colors shadow-sm inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {generating ? <Icon name="loader" className="w-4 h-4 animate-spin" /> : <Icon name="sparkles" className="w-4 h-4" />}
                {generating ? 'Thinking…' : 'Generate tasks'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="px-5 py-2.5 border-b border-gray-100 dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400 flex items-center gap-2 shrink-0">
              <Icon name="list-plus" className="w-3.5 h-3.5" />
              <span className="font-medium text-gray-600 dark:text-gray-300">Preview</span>
              <span className="text-gray-300 dark:text-gray-600">·</span>
              {included.length} selected · {spikeCount} {spikeCount === 1 ? 'spike' : 'spikes'} · {included.length - spikeCount} work {included.length - spikeCount === 1 ? 'task' : 'tasks'}
              <span className="ml-auto hidden sm:inline text-gray-400 dark:text-gray-500">Edit anything before adding</span>
            </div>
            <div className={`p-4 space-y-2 overflow-y-auto transition-opacity ${refining ? 'opacity-50 pointer-events-none' : ''}`}>
              {drafts.map((d) => {
                const isSpike = d.kind === 'spike';
                return (
                  <div key={d.key} className={`rounded-xl border p-3 transition-colors ${
                    d.included
                      ? isSpike
                        ? 'border-violet-200 dark:border-violet-800/50 bg-violet-50/40 dark:bg-violet-900/10'
                        : 'border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/30'
                      : 'border-gray-100 dark:border-gray-800 opacity-50'
                  }`}>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={d.included}
                        onChange={(e) => updateDraft(d.key, { included: e.target.checked })}
                        className="shrink-0 cursor-pointer"
                        title={d.included ? 'Include in sprint' : 'Skip'}
                      />
                      <button
                        onClick={() => updateDraft(d.key, { kind: (isSpike ? 'task' : 'spike') as TaskKind })}
                        className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors cursor-pointer ${
                          isSpike
                            ? 'bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 border-violet-200/60 dark:border-violet-800/50'
                            : 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-200/60 dark:border-blue-800/50'
                        }`}
                        title="Click to switch between work task and spike"
                      >
                        <Icon name={isSpike ? 'flask' : 'list-plus'} className="w-3 h-3" />
                        {isSpike ? 'Spike' : 'Task'}
                      </button>
                      <input
                        value={d.title}
                        onChange={(e) => updateDraft(d.key, { title: e.target.value })}
                        className="flex-1 min-w-0 text-sm font-medium text-gray-800 dark:text-gray-100 bg-transparent border-b border-transparent focus:border-blue-400 outline-none py-0.5"
                      />
                      <input
                        type="number"
                        min={1}
                        max={21}
                        value={d.estimate}
                        onChange={(e) => updateDraft(d.key, { estimate: Math.max(1, Math.min(21, Number(e.target.value) || 1)) })}
                        className="w-14 text-center text-xs px-1 py-1 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500"
                        title="Estimate (points)"
                      />
                      <button
                        onClick={() => setDrafts((prev) => prev.filter((x) => x.key !== d.key))}
                        className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors shrink-0"
                        title="Remove from list"
                      >
                        <Icon name="close" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <textarea
                      value={d.description}
                      onChange={(e) => updateDraft(d.key, { description: e.target.value })}
                      rows={2}
                      placeholder="Description"
                      className="w-full mt-2 text-xs text-gray-600 dark:text-gray-300 bg-transparent border border-transparent hover:border-gray-200 dark:hover:border-gray-700 focus:border-blue-400 rounded-md px-1.5 py-1 outline-none resize-none"
                    />
                    {isSpike ? (
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-violet-700 dark:text-violet-300">
                        <Icon name="lightbulb" className="w-3.5 h-3.5 shrink-0" />
                        <input
                          value={d.unknowns ?? ''}
                          onChange={(e) => updateDraft(d.key, { unknowns: e.target.value })}
                          placeholder="Unknown this spike resolves…"
                          className="flex-1 bg-transparent outline-none placeholder:text-violet-400/70 dark:placeholder:text-violet-400/50"
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Refine with AI — ask for more or adjustments before creating */}
            <div className="px-4 py-3 border-t border-gray-100 dark:border-gray-700 shrink-0 space-y-2 bg-gray-50/50 dark:bg-white/[0.02]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-gray-400 dark:text-gray-500 inline-flex items-center gap-1 mr-0.5">
                  <Icon name="wand" className="w-3.5 h-3.5" /> Ask AI to adjust:
                </span>
                {['Add more spikes', 'Add more tasks', 'Split large tasks', 'Make one task smaller'].map((q) => (
                  <button
                    key={q}
                    onClick={() => handleRefine(q)}
                    disabled={refining || creating}
                    className="text-[11px] font-medium px-2 py-1 rounded-full border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-violet-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-500/5 transition-colors disabled:opacity-40"
                  >
                    {q}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleRefine(instruction); } }}
                  disabled={refining || creating}
                  placeholder="e.g. add a spike for deployment, split the UI task in two, drop the analytics task…"
                  className="flex-1 min-w-0 h-8 border border-gray-300 dark:border-gray-600 rounded-lg px-3 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50"
                />
                <button
                  onClick={() => handleRefine(instruction)}
                  disabled={refining || creating || instruction.trim().length < 2}
                  className="h-8 px-3 shrink-0 text-sm font-medium rounded-lg text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 transition-colors inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  {refining ? <Icon name="loader" className="w-4 h-4 animate-spin" /> : <Icon name="wand" className="w-4 h-4" />}
                  {refining ? 'Revising…' : 'Refine'}
                </button>
              </div>
              {refineError ? (
                <div className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
                  <Icon name="triangle-alert" className="w-3.5 h-3.5 mt-px shrink-0" />
                  <span className="break-words">{refineError}</span>
                </div>
              ) : null}
            </div>

            {createError ? (
              <div className="px-5 pb-2 text-sm text-red-600 dark:text-red-400 shrink-0">{createError}</div>
            ) : null}
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-gray-200 dark:border-gray-700 shrink-0">
              <button
                onClick={() => { setStep('idea'); setCreateError(null); setRefineError(null); }}
                disabled={creating || refining}
                className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Icon name="chevron-right" className="w-3.5 h-3.5 rotate-180" /> Back
              </button>
              <div className="flex items-center gap-2">
                <label className="text-xs text-gray-500 dark:text-gray-400">Add to</label>
                <select
                  value={sprintId}
                  onChange={(e) => setSprintId(e.target.value)}
                  disabled={refining}
                  className="px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                >
                  {sprints.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <button
                  onClick={handleCreate}
                  disabled={creating || refining || included.length === 0 || !sprintId}
                  className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white rounded-lg transition-colors shadow-sm inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {creating ? <Icon name="loader" className="w-4 h-4 animate-spin" /> : <Icon name="plus" className="w-4 h-4" />}
                  {creating ? 'Adding…' : `Add ${included.length} ${included.length === 1 ? 'task' : 'tasks'}`}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
