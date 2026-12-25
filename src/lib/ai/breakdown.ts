/**
 * AI project-idea breakdown — pure prompt construction and response
 * parsing. No I/O here so both are unit-testable; the network call lives
 * in ./provider.ts.
 */
import type { BreakdownTask } from '../types';

export const MAX_BREAKDOWN_TASKS = 15;
export const MIN_ESTIMATE = 1;
export const MAX_ESTIMATE = 21;

export function buildBreakdownPrompt(idea: string, context?: string): { system: string; user: string } {
  const system = [
    'You are a senior tech lead helping break a project idea into a backlog of executable tasks for a sprint board.',
    'Mix two kinds of items:',
    '- "spike": a timeboxed investigation to resolve a specific unknown or risk (e.g. which library to pick, whether an API supports a need, how a system behaves). Its description states the question to answer and the expected outcome. Only use a spike when there is real uncertainty — not for routine work.',
    '- "task": concrete, deliverable work that produces a known outcome.',
    'Order the list so enabling spikes and prerequisites come before the work that depends on them.',
    'Estimates are story points using the sequence 1, 2, 3, 5, 8, 13, 21.',
    'Respond with STRICT JSON and nothing else, shaped exactly like:',
    '{"tasks":[{"title":"short imperative title","description":"1-3 sentences of what/why","kind":"task"|"spike","estimate":3,"unknowns":"for spikes only: the specific unknown to resolve, else null"}]}',
    `Return between 4 and ${MAX_BREAKDOWN_TASKS} tasks. No prose, no markdown, no code fences.`,
  ].join('\n');

  const user = context?.trim()
    ? `Project idea:\n${idea.trim()}\n\nAdditional context:\n${context.trim()}`
    : `Project idea:\n${idea.trim()}`;

  return { system, user };
}

/**
 * Prompt for refining an existing (possibly user-edited) backlog: add,
 * remove, split, retype, or re-estimate items without disturbing the rest.
 */
export function buildRefinePrompt(
  idea: string,
  context: string | undefined,
  existing: BreakdownTask[],
  instruction: string
): { system: string; user: string } {
  const system = [
    'You are revising an existing backlog of work tasks and spikes for a sprint board, based on a user request.',
    'Apply the requested change: add items, remove items, split or merge items, change an item between "task" and "spike", or adjust estimates.',
    'Keep every item the user did not ask to change EXACTLY as it is (same title, description, kind, estimate, unknowns), and preserve the ordering unless the request implies reordering.',
    'Definitions: "spike" = a timeboxed investigation to resolve a specific unknown (its description states the question and expected outcome; "unknowns" names the specific unknown). "task" = concrete deliverable work. Only use spikes for real uncertainty.',
    'Estimates are story points from 1, 2, 3, 5, 8, 13, 21.',
    'Respond with STRICT JSON of the COMPLETE updated list and nothing else, shaped exactly like:',
    '{"tasks":[{"title":"short imperative title","description":"1-3 sentences of what/why","kind":"task"|"spike","estimate":3,"unknowns":"for spikes only: the specific unknown, else null"}]}',
    `Return between 1 and ${MAX_BREAKDOWN_TASKS} tasks. No prose, no markdown, no code fences.`,
  ].join('\n');

  const parts = [`Project idea:\n${idea.trim()}`];
  if (context?.trim()) parts.push(`Additional context:\n${context.trim()}`);
  parts.push(`Current task list (JSON):\n${JSON.stringify({ tasks: existing })}`);
  parts.push(`Change requested:\n${instruction.trim()}`);

  return { system, user: parts.join('\n\n') };
}

/** Strip code fences and extract the first JSON object from model output. */
function extractJson(text: string): unknown {
  let t = text.trim();
  // ```json ... ``` fences
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  if (!t.startsWith('{')) {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error('AI response did not contain JSON');
    }
    t = t.slice(start, end + 1);
  }
  try {
    return JSON.parse(t);
  } catch {
    throw new Error('AI response was not valid JSON');
  }
}

function clampEstimate(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 3;
  const rounded = Math.round(n);
  return Math.min(MAX_ESTIMATE, Math.max(MIN_ESTIMATE, rounded));
}

function normalizeKind(value: unknown): 'task' | 'spike' {
  const v = String(value ?? '').toLowerCase();
  if (v === 'spike' || v.includes('spike') || v.includes('research') || v.includes('investigat')) return 'spike';
  return 'task';
}

/**
 * Validate and normalise a model response into safe BreakdownTasks.
 * Repairs common model sloppiness (code fences, string estimates, odd
 * kind labels, duplicates, overflow) and throws only when nothing usable
 * came back.
 */
export function parseBreakdownResponse(text: string): BreakdownTask[] {
  const data = extractJson(text) as { tasks?: unknown };
  const raw = Array.isArray(data?.tasks) ? data.tasks : null;
  if (!raw) throw new Error('AI response is missing a tasks array');

  const seen = new Set<string>();
  const out: BreakdownTask[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const it = item as Record<string, unknown>;
    const title = String(it.title ?? '').trim().slice(0, 120);
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const kind = normalizeKind(it.kind);
    const description = String(it.description ?? '').trim().slice(0, 600);
    const unknownsRaw = it.unknowns == null ? '' : String(it.unknowns).trim().slice(0, 400);
    const task: BreakdownTask = {
      title,
      description,
      kind,
      estimate: clampEstimate(it.estimate),
      unknowns: kind === 'spike' && unknownsRaw ? unknownsRaw : null,
    };
    out.push(task);
    if (out.length >= MAX_BREAKDOWN_TASKS) break;
  }

  if (out.length === 0) throw new Error('AI returned no usable tasks');
  return out;
}
