import { buildBreakdownPrompt, buildRefinePrompt, parseBreakdownResponse, MAX_BREAKDOWN_TASKS } from '../ai/breakdown';

describe('buildBreakdownPrompt', () => {
  it('embeds the idea and instructs spike vs task distinction with strict JSON', () => {
    const { system, user } = buildBreakdownPrompt('A team habit tracker');
    expect(user).toContain('A team habit tracker');
    expect(system).toMatch(/spike/i);
    expect(system).toMatch(/unknown/i);
    expect(system).toMatch(/task/i);
    expect(system).toContain('"kind"');
    expect(system).toContain('"estimate"');
    expect(system).toMatch(/STRICT JSON/i);
  });

  it('appends optional context when provided', () => {
    const { user } = buildBreakdownPrompt('Idea', 'Next.js + SQLite, 2 week deadline');
    expect(user).toContain('Next.js + SQLite, 2 week deadline');
  });

  it('omits the context section when context is blank', () => {
    const { user } = buildBreakdownPrompt('Idea', '   ');
    expect(user).not.toContain('Additional context');
  });
});

describe('buildRefinePrompt', () => {
  const existing = [
    { title: 'Build login', description: 'Form + validation', kind: 'task' as const, estimate: 5, unknowns: null },
  ];

  it('embeds the idea, the current list as JSON, and the requested change', () => {
    const { system, user } = buildRefinePrompt('Habit tracker', 'Next.js', existing, 'Add more spikes');
    expect(user).toContain('Habit tracker');
    expect(user).toContain('Next.js');
    expect(user).toContain(JSON.stringify({ tasks: existing }));
    expect(user).toContain('Add more spikes');
    expect(system).toMatch(/Keep every item the user did not ask to change/i);
    expect(system).toContain('"kind"');
    expect(system).toMatch(/STRICT JSON/i);
  });

  it('omits the context block when context is blank', () => {
    const { user } = buildRefinePrompt('Idea', undefined, existing, 'Split tasks');
    expect(user).not.toContain('Additional context');
  });
});

describe('parseBreakdownResponse', () => {
  it('parses a clean JSON response', () => {
    const tasks = parseBreakdownResponse(JSON.stringify({
      tasks: [
        { title: 'Spike: pick auth library', description: 'Compare Passport vs custom JWT.', kind: 'spike', estimate: 3, unknowns: 'Which auth flow supports OAuth + magic links?' },
        { title: 'Build login form', description: 'Email + password form with validation.', kind: 'task', estimate: 5, unknowns: null },
      ],
    }));
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toEqual({
      title: 'Spike: pick auth library',
      description: 'Compare Passport vs custom JWT.',
      kind: 'spike',
      estimate: 3,
      unknowns: 'Which auth flow supports OAuth + magic links?',
    });
    expect(tasks[1].kind).toBe('task');
    expect(tasks[1].unknowns).toBeNull();
  });

  it('strips markdown code fences and surrounding prose', () => {
    const text = 'Here you go:\n```json\n{"tasks":[{"title":"Do the thing","kind":"task","estimate":2}]}\n```\nEnjoy!';
    const tasks = parseBreakdownResponse(text);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toBe('Do the thing');
  });

  it('normalises sloppy kind labels to spike/task', () => {
    const tasks = parseBreakdownResponse(JSON.stringify({
      tasks: [
        { title: 'Investigate websocket options', kind: 'Research', estimate: 2 },
        { title: 'Implement chat', kind: 'Task', estimate: 8 },
        { title: 'Risk check', kind: 'SPIKE', estimate: 1 },
        { title: 'Mystery', kind: 'chore', estimate: 3 },
      ],
    }));
    expect(tasks.map(t => t.kind)).toEqual(['spike', 'task', 'spike', 'task']);
  });

  it('clamps estimates into 1..21 and repairs non-numeric values', () => {
    const tasks = parseBreakdownResponse(JSON.stringify({
      tasks: [
        { title: 'Too big', kind: 'task', estimate: 999 },
        { title: 'Zero', kind: 'task', estimate: 0 },
        { title: 'Stringy', kind: 'task', estimate: '5' },
        { title: 'Broken', kind: 'task', estimate: 'abc' },
      ],
    }));
    expect(tasks.map(t => t.estimate)).toEqual([21, 1, 5, 3]);
  });

  it('dedupes by case-insensitive title and drops untitled entries', () => {
    const tasks = parseBreakdownResponse(JSON.stringify({
      tasks: [
        { title: 'Write tests', kind: 'task', estimate: 3 },
        { title: 'write tests', kind: 'task', estimate: 3 },
        { title: '   ', kind: 'task', estimate: 2 },
        { title: 'Ship it', kind: 'task', estimate: 1 },
      ],
    }));
    expect(tasks.map(t => t.title)).toEqual(['Write tests', 'Ship it']);
  });

  it('caps the list at MAX_BREAKDOWN_TASKS', () => {
    const raw = { tasks: Array.from({ length: 40 }, (_, i) => ({ title: `Task ${i}`, kind: 'task', estimate: 2 })) };
    expect(parseBreakdownResponse(JSON.stringify(raw))).toHaveLength(MAX_BREAKDOWN_TASKS);
  });

  it('drops unknowns on non-spike items', () => {
    const tasks = parseBreakdownResponse(JSON.stringify({
      tasks: [{ title: 'Plain task', kind: 'task', estimate: 2, unknowns: 'not a spike' }],
    }));
    expect(tasks[0].unknowns).toBeNull();
  });

  it('throws when the response is not JSON', () => {
    expect(() => parseBreakdownResponse('I could not do that, sorry.')).toThrow(/JSON/);
  });

  it('throws when usable tasks are missing', () => {
    expect(() => parseBreakdownResponse('{"foo": 1}')).toThrow(/tasks/);
    expect(() => parseBreakdownResponse('{"tasks": []}')).toThrow(/no usable/i);
  });
});
