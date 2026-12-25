import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, getMemberRole, AuthError } from '@/lib/auth';
import { breakdownIdeaWithAI, isAIConfigured, AIUnconfiguredError } from '@/lib/ai/provider';

const MAX_IDEA_LENGTH = 4000;
const MAX_CONTEXT_LENGTH = 2000;

// POST /api/ai/breakdown — turn a project idea into proposed tasks/spikes.
// Does not write to the board; the client reviews the proposals and creates
// the accepted ones through the normal task API.
export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = await req.json() as { projectId?: string; idea?: string; context?: string };
    const projectId = body.projectId;
    const idea = (body.idea ?? '').trim();
    const context = (body.context ?? '').trim();

    if (!projectId) return NextResponse.json({ error: 'projectId required' }, { status: 400 });
    if (idea.length < 3) return NextResponse.json({ error: 'Describe the idea in a few words first' }, { status: 400 });
    if (idea.length > MAX_IDEA_LENGTH) return NextResponse.json({ error: `Idea too long (max ${MAX_IDEA_LENGTH} chars)` }, { status: 400 });

    // Only owner/editor may generate; viewers get 403 like other mutations
    const role = await getMemberRole(projectId, session.memberId);
    if (role === 'viewer' || role === null) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    if (!isAIConfigured()) {
      return NextResponse.json({ error: new AIUnconfiguredError().message }, { status: 503 });
    }

    const tasks = await breakdownIdeaWithAI(idea, context.slice(0, MAX_CONTEXT_LENGTH) || undefined);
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
