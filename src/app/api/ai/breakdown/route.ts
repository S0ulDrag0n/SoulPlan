import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, getMemberRole, AuthError } from '@/lib/auth';
import { breakdownIdeaWithAI, refineBreakdownWithAI, isAIConfigured, AIUnconfiguredError } from '@/lib/ai/provider';
import { parseBreakdownResponse } from '@/lib/ai/breakdown';
import type { BreakdownTask } from '@/lib/types';

const MAX_IDEA_LENGTH = 4000;
const MAX_CONTEXT_LENGTH = 2000;
const MAX_INSTRUCTION_LENGTH = 1000;

// POST /api/ai/breakdown — turn a project idea into proposed tasks/spikes.
//   { projectId, idea, context? }                      → generate a new list
//   { projectId, idea, context?, existing, instruction } → revise an existing
//                                                        preview list (add more,
//                                                        split, remove, retype…)
// Does not write to the board; the client previews/edits the proposals and
// creates only the accepted ones through the normal task API.
export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = await req.json() as {
      projectId?: string; idea?: string; context?: string;
      existing?: unknown; instruction?: string;
    };
    const projectId = body.projectId;
    const idea = (body.idea ?? '').trim();
    const context = (body.context ?? '').trim();
    const instruction = (body.instruction ?? '').trim();

    if (!projectId) return NextResponse.json({ error: 'projectId required' }, { status: 400 });
    if (idea.length < 3) return NextResponse.json({ error: 'Describe the idea in a few words first' }, { status: 400 });
    if (idea.length > MAX_IDEA_LENGTH) return NextResponse.json({ error: `Idea too long (max ${MAX_IDEA_LENGTH} chars)` }, { status: 400 });
    if (instruction.length > MAX_INSTRUCTION_LENGTH) {
      return NextResponse.json({ error: `Adjustment request too long (max ${MAX_INSTRUCTION_LENGTH} chars)` }, { status: 400 });
    }

    // Only owner/editor may generate; viewers get 403 like other mutations
    const role = await getMemberRole(projectId, session.memberId);
    if (role === 'viewer' || role === null) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    if (!isAIConfigured()) {
      return NextResponse.json({ error: new AIUnconfiguredError().message }, { status: 503 });
    }

    let tasks: BreakdownTask[];
    if (instruction.length > 0) {
      // Refine mode: validate/normalise the current preview list as the baseline
      let baseline: BreakdownTask[] = [];
      if (Array.isArray(body.existing)) {
        try {
          baseline = parseBreakdownResponse(JSON.stringify({ tasks: body.existing }));
        } catch {
          baseline = []; // unparseable baseline — treat as a fresh generation with the instruction as guidance
        }
      }
      tasks = await refineBreakdownWithAI(idea, context || undefined, baseline, instruction);
    } else {
      tasks = await breakdownIdeaWithAI(idea, context || undefined);
    }
    return NextResponse.json({ tasks });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    if (err instanceof AIUnconfiguredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error('POST /api/ai/breakdown error:', err);
    return NextResponse.json({ error: (err as Error).message || 'Breakdown failed' }, { status: 502 });
  }
}
