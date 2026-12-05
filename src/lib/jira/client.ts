/**
 * Jira REST API client — supports both Cloud and Server/Data Center.
 * Issues: REST API v2 (Cloud via the enhanced /search/jql endpoint, Server
 * via legacy /search which Atlassian keeps on Server/DC). Boards/sprints:
 * the Agile (/rest/agile/1.0) API.
 */
import type { JiraSprint, JiraIssue } from '../types';

export interface JiraConfigParams {
  baseUrl: string;
  email: string | null;
  apiToken: string; // decrypted
  jiraType: 'cloud' | 'server';
  boardId: string | null;
}

/** Hard caps so a misbehaving site can't loop us forever. */
const MAX_SEARCH_PAGES = 20;
const MAX_LIST_PAGES = 10;
const MAX_429_RETRIES = 3;

export class JiraClient {
  private baseUrl: string;
  private authHeaders: Record<string, string>;
  private jiraType: 'cloud' | 'server';

  constructor(params: JiraConfigParams) {
    this.baseUrl = params.baseUrl.replace(/\/$/, '');
    this.jiraType = params.jiraType;

    if (params.jiraType === 'cloud') {
      // Cloud: Basic auth with email:api_token
      const credentials = Buffer.from(`${params.email}:${params.apiToken}`).toString('base64');
      this.authHeaders = { Authorization: `Basic ${credentials}` };
    } else {
      // Server/Data Center: Bearer token (PAT) or Basic auth with username:password
      this.authHeaders = { Authorization: `Bearer ${params.apiToken}` };
    }
  }

  private getHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...this.authHeaders,
      ...extra,
    };
  }

  private async requestRaw(path: string, options?: RequestInit): Promise<Response> {
    const url = `${this.baseUrl}${path}`;
    return fetch(url, {
      ...options,
      headers: this.getHeaders(options?.headers as Record<string, string>),
    });
  }

  private async parseError(res: Response): Promise<string> {
    const body = (await res.text().catch(() => '')) || res.statusText;
    // Jira error bodies are usually { errorMessages: [], errors: {} }
    try {
      const parsed = JSON.parse(body) as { errorMessages?: string[]; errors?: Record<string, string> };
      const msgs = [
        ...(parsed.errorMessages ?? []),
        ...Object.entries(parsed.errors ?? {}).map(([k, v]) => `${k}: ${v}`),
      ];
      if (msgs.length > 0) return `Jira API error ${res.status}: ${msgs.join('; ')}`;
    } catch { /* not JSON — fall back to raw body */ }
    return `Jira API error ${res.status}: ${body.slice(0, 500)}`;
  }

  private async request(path: string, options?: RequestInit): Promise<unknown> {
    // Rate limiting (429): honor Retry-After (seconds or HTTP-date), capped.
    for (let attempt = 0; ; attempt++) {
      const res = await this.requestRaw(path, options);
      if (res.status !== 429 || attempt >= MAX_429_RETRIES) {
        if (!res.ok) throw new Error(await this.parseError(res));
        if (res.status === 204) return null;
        return res.json();
      }
      await this.backoff(res.headers.get('Retry-After'));
    }
  }

  private backoff(retryAfter: string | null): Promise<void> {
    let ms = 5000; // documented default fallback
    if (retryAfter) {
      const secs = Number(retryAfter);
      if (!Number.isNaN(secs)) ms = secs * 1000;
      else {
        const date = Date.parse(retryAfter);
        if (!Number.isNaN(date)) ms = Math.max(1000, date - Date.now());
      }
    }
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // ─── Connection test ────────────────────────────────────
  //
  // /rest/api/2/serverInfo is anonymously accessible on Cloud, so it
  // returns 200 even with WRONG credentials — it can't verify auth.
  // /rest/api/2/myself requires valid credentials and identifies the user.

  async testConnection(): Promise<{ ok: boolean; identity?: unknown; error?: string }> {
    try {
      const identity = await this.request('/rest/api/2/myself');
      return { ok: true, identity };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }

  // ─── Agile API (boards, sprints) ─────────────────────────

  async getBoards(): Promise<{ id: number; name: string; type: string }[]> {
    return this.pagedList('/rest/agile/1.0/board') as Promise<{ id: number; name: string; type: string }[]>;
  }

  async getSprints(boardId: number): Promise<JiraSprint[]> {
    const raw = await this.pagedList(`/rest/agile/1.0/board/${boardId}/sprint`) as {
      id: number; name: string; state: string; startDate?: string; endDate?: string; originBoardId?: number;
    }[];
    return raw.map(s => ({
      id: String(s.id),
      name: s.name,
      state: s.state,
      startDate: s.startDate ?? null,
      endDate: s.endDate ?? null,
      boardId: s.originBoardId ?? null,
    }));
  }

  /**
   * Walk a paginated Agile API collection (startAt/maxResults + total).
   */
  private async pagedList(path: string): Promise<unknown[]> {
    const all: unknown[] = [];
    let startAt = 0;
    for (let page = 0; page < MAX_LIST_PAGES; page++) {
      const sep = path.includes('?') ? '&' : '?';
      const data = await this.request(`${path}${sep}startAt=${startAt}&maxResults=100`) as {
        values?: unknown[]; total?: number; isLast?: boolean;
      };
      const values = data.values ?? [];
      all.push(...values);
      const total = data.total ?? all.length;
      startAt += values.length;
      if (data.isLast === true || values.length === 0 || startAt >= total) break;
    }
    return all;
  }

  // ─── Issues ──────────────────────────────────────────────
  //
  // Cloud: POST /rest/api/2/search/jql — the documented replacement for the
  // removed /search endpoint (nextPageToken pagination). Server/DC: the
  // legacy POST /rest/api/2/search still exists and uses startAt/total.

  private async searchIssues(jql: string, fields: string[], maxResults = 100): Promise<JiraApiIssue[]> {
    if (this.jiraType === 'cloud') return this.searchIssuesCloud(jql, fields, maxResults);
    return this.searchIssuesServer(jql, fields, maxResults);
  }

  private async searchIssuesCloud(jql: string, fields: string[], maxResults: number): Promise<JiraApiIssue[]> {
    const issues: JiraApiIssue[] = [];
    let nextPageToken: string | undefined;
    for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
      const body: Record<string, unknown> = { jql, maxResults, fields };
      if (nextPageToken) body.nextPageToken = nextPageToken;
      const data = await this.request('/rest/api/2/search/jql', {
        method: 'POST',
        body: JSON.stringify(body),
      }) as { issues?: JiraApiIssue[]; nextPageToken?: string; isLast?: boolean };
      issues.push(...(data.issues ?? []));
      if (!data.nextPageToken) break;
      nextPageToken = data.nextPageToken;
    }
    return issues;
  }

  private async searchIssuesServer(jql: string, fields: string[], maxResults: number): Promise<JiraApiIssue[]> {
    const issues: JiraApiIssue[] = [];
    let startAt = 0;
    for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
      const data = await this.request('/rest/api/2/search', {
        method: 'POST',
        body: JSON.stringify({ jql, maxResults, startAt, fields }),
      }) as { issues?: JiraApiIssue[]; total?: number };
      const pageIssues = data.issues ?? [];
      issues.push(...pageIssues);
      startAt += pageIssues.length;
      if (pageIssues.length === 0 || startAt >= (data.total ?? startAt)) break;
    }
    return issues;
  }

  async searchEpics(jql: string = 'issuetype = Epic ORDER BY updated DESC'): Promise<JiraIssue[]> {
    const data = await this.searchIssues(jql, ['summary', 'status', 'customfield_10011', 'assignee']);
    return data.map(this.mapIssue);
  }

  /**
   * Children of an epic. 'Epic Link' is the classic/company-managed JQL
   * field; team-managed and new-epics sites removed it, where `parent`
   * finds epic children instead. Tried in that order.
   */
  async getEpicIssues(epicKey: string): Promise<JiraIssue[]> {
    const quoted = `"${epicKey}"`;
    const fields = ['summary', 'status', 'customfield_10011', 'assignee', 'sprint'];
    try {
      const data = await this.searchIssues(`'Epic Link' = ${quoted} ORDER BY rank ASC`, fields, 200);
      return data.map(this.mapIssue);
    } catch (err) {
      if (!/Epic Link/i.test((err as Error).message)) throw err;
    }
    const data = await this.searchIssues(
      `parent = ${quoted} AND issuetype not in (subTaskIssueTypes()) ORDER BY rank ASC`,
      fields, 200
    );
    return data.map(this.mapIssue);
  }

  async getIssue(key: string): Promise<JiraIssue> {
    const data = await this.request(`/rest/api/2/issue/${key}`) as JiraApiIssue;
    return this.mapIssue(data);
  }

  async createIssue(fields: Record<string, unknown>): Promise<{ id: string; key: string }> {
    const data = await this.request('/rest/api/2/issue', {
      method: 'POST',
      body: JSON.stringify({ fields }),
    }) as { id: string; key: string };
    return data;
  }

  async updateIssue(key: string, fields: Record<string, unknown>): Promise<void> {
    await this.request(`/rest/api/2/issue/${key}`, {
      method: 'PUT',
      body: JSON.stringify({ fields }),
    });
  }

  // ─── Fields ─────────────────────────────────────────────

  async getFields(): Promise<{ id: string; name: string; custom: boolean }[]> {
    const data = await this.request('/rest/api/2/field') as { id: string; name: string; custom: boolean }[];
    return data;
  }

  /** Returns the account behind the credentials (auth-required endpoint). */
  async getMyself(): Promise<unknown> {
    return this.request('/rest/api/2/myself');
  }

  // ─── Issue mapping ──────────────────────────────────────

  private mapIssue = (issue: JiraApiIssue): JiraIssue => {
    const fields = (issue.fields ?? {}) as Record<string, unknown>;
    const status = (fields.status as { name?: string } | undefined)?.name ?? 'Unknown';
    const storyPoints = (fields.customfield_10011 as number | null | undefined) ?? null;
    // /search returns the sprint field as an ARRAY; only the agile
    // endpoints return an object. Accept both, last entry wins.
    const rawSprint = fields.sprint;
    const sprintObj = Array.isArray(rawSprint)
      ? (rawSprint[rawSprint.length - 1] as { id?: number } | undefined)
      : (rawSprint as { id?: number } | undefined | null);
    const assigneeField = fields.assignee as { displayName?: string } | undefined | null;

    return {
      id: issue.id,
      key: issue.key,
      summary: (fields.summary as string) ?? '',
      status,
      storyPoints,
      sprintId: sprintObj?.id != null ? String(sprintObj.id) : null,
      assignee: assigneeField?.displayName ?? null,
    };
  }
}

// Internal type for the raw Jira API response
interface JiraApiIssue {
  id: string;
  key: string;
  fields: Record<string, unknown> | null;
}

/**
 * Convert a plain-text description to Atlassian Document Format, which
 * Cloud requires for the description field (Server/DC uses wiki strings).
 * Blank lines start new paragraphs; single newlines become hard breaks.
 */
export function toAdfDoc(text: string): { type: 'doc'; version: 1; content: { type: 'paragraph'; content: ({ type: 'text'; text: string } | { type: 'hardBreak' })[] }[] } {
  const paragraphs = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map(paragraph => ({
      type: 'paragraph',
      content: paragraph.split('\n').flatMap((line, idx) => {
        const parts: ({ type: 'text'; text: string } | { type: 'hardBreak' })[] = [];
        if (idx > 0) parts.push({ type: 'hardBreak' });
        if (line) parts.push({ type: 'text', text: line });
        return parts;
      }),
    })),
  };
}
