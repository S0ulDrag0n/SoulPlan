/**
 * Provider call for the AI breakdown — any OpenAI-compatible
 * chat-completions endpoint (OpenAI, OpenRouter, Ollama, LM Studio, …).
 *
 * Environment:
 *   SOULPLAN_AI_API_KEY   (required)  bearer token for the endpoint
 *   SOULPLAN_AI_BASE_URL  (optional)  default https://api.openai.com/v1
 *   SOULPLAN_AI_MODEL     (optional)  default gpt-4o-mini
 */
import type { BreakdownTask } from '../types';
import { buildBreakdownPrompt, parseBreakdownResponse } from './breakdown';

export class AIUnconfiguredError extends Error {
  constructor() {
    super('AI is not configured. Set SOULPLAN_AI_API_KEY (and optionally SOULPLAN_AI_BASE_URL / SOULPLAN_AI_MODEL) on the server.');
    this.name = 'AIUnconfiguredError';
  }
}

export function isAIConfigured(): boolean {
  return !!process.env.SOULPLAN_AI_API_KEY;
}

export async function breakdownIdeaWithAI(idea: string, context?: string): Promise<BreakdownTask[]> {
  const apiKey = process.env.SOULPLAN_AI_API_KEY;
  if (!apiKey) throw new AIUnconfiguredError();

  const baseUrl = (process.env.SOULPLAN_AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.SOULPLAN_AI_MODEL || 'gpt-4o-mini';
  const { system, user } = buildBreakdownPrompt(idea, context);

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`AI provider error ${res.status}: ${body.slice(0, 300)}`);
  }

  const data = await res.json() as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI provider returned an empty response');

  return parseBreakdownResponse(content);
}
