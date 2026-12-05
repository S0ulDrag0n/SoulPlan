import { JiraClient, toAdfDoc } from '../jira/client';

// Verify the JiraClient's wire behavior against Atlassian's documented
// endpoints and payloads — with fetch mocked, so no real Jira is contacted.

const originalFetch = global.fetch;
let fetchMock: jest.Mock;

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

function useFetch(handler: (url: string, init?: RequestInit) => { status: number; body?: unknown; headers?: Record<string, string> }) {
  fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
    const h = handler(url, init);
    return new Response(h.body === undefined ? null : JSON.stringify(h.body), {
      status: h.status,
      headers: { 'Content-Type': 'application/json', ...(h.headers ?? {}) },
    });
  }) as unknown as jest.Mock;
  global.fetch = fetchMock as unknown as typeof fetch;
}

function cloudClient(): JiraClient;
function cloudClient(): JiraClient;
function cloudClient(): JiraClient {
  return new JiraClient({
    baseUrl: 'https://acme.atlassian.net',
    email: 'bot@acme.com',
    apiToken: 'TOKEN123',
    jiraType: 'cloud',
    boardId: null,
  });
}

function serverClient(): JiraClient {
  return new JiraClient({
    baseUrl: 'https://jira.acme.internal',
    email: null,
    apiToken: 'PAT-XYZ',
    jiraType: 'server',
    boardId: null,
  });
}

describe('JiraClient wire behavior (no live Jira)', () => {
  it('verifies AUTH via GET /rest/api/2/myself with Basic email:token (serverInfo is anonymous and can\'t)', async () => {
    useFetch(() => ({ status: 200, body: { key: 'bot@acme.com', displayName: 'Bot' } }));
    const client = cloudClient();
    const r = await client.testConnection();
    expect(r.ok).toBe(true);
    expect(r.identity).toEqual({ key: 'bot@acme.com', displayName: 'Bot' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://acme.atlassian.net/rest/api/2/myself');
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('bot@acme.com:TOKEN123').toString('base64')}`
    );
  });

  it('testConnection reports the failure reason on bad credentials', async () => {
    useFetch(() => ({ status: 401, body: { errorMessages: ['Unauthorized'] } }));
    const client = cloudClient();
    const r = await client.testConnection();
    expect(r.ok).toBe(false);
    expect(r.error).toContain('401');
  });

  it('sends Bearer auth for server type', async () => {
    useFetch(() => ({ status: 200, body: {} }));
    const client = serverClient();
    await client.getBoards();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer PAT-XYZ');
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('https://jira.acme.internal/rest/agile/1.0/board?startAt=0&maxResults=100');
  });

  it('GETs boards across pages (startAt/total) and sprints via the Agile API', async () => {
    useFetch((url) => {
      if (url.includes('/board?startAt=0&')) {
        return { status: 200, body: { values: [{ id: 84, name: 'scrum board', type: 'scrum' }], startAt: 0, maxResults: 1, total: 2 } };
      }
      if (url.includes('/board?startAt=1&')) {
        return { status: 200, body: { values: [{ id: 92, name: 'kanban board', type: 'kanban' }], startAt: 1, maxResults: 1, total: 2, isLast: true } };
      }
      if (url.includes('/board/84/sprint')) {
        return { status: 200, body: { values: [{ id: 37, name: 'sprint 2', state: 'future', originBoardId: 84 }] } };
      }
      return { status: 404 };
    });
    const client = cloudClient();
    const boards = await client.getBoards();
    expect(boards).toHaveLength(2);
    expect(fetchMock.mock.calls[1][0]).toContain('/board?startAt=1&maxResults=100');
    const sprints = await client.getSprints(84 as unknown as number);
    expect(sprints[0].id).toBe('37');
    expect(sprints[0].boardId).toBe(84);
    expect(fetchMock.mock.calls[2][0]).toBe('https://acme.atlassian.net/rest/agile/1.0/board/84/sprint?startAt=0&maxResults=100');
  });

  it('cloud search uses the replacement POST /rest/api/2/search/jql endpoint and follows nextPageToken', async () => {
    useFetch((url, init) => {
      if (url.includes('/search/jql')) {
        const body = JSON.parse((init?.body as string) ?? '{}');
        if (!body.nextPageToken) {
          return { status: 200, body: { issues: [{ id: '1', key: 'E-1', fields: {} }], nextPageToken: 'T2' } };
        }
        return { status: 200, body: { issues: [{ id: '2', key: 'E-2', fields: {} }], isLast: true } };
      }
      return { status: 404 };
    });
    const client = cloudClient();
    const issues = await client.searchEpics();
    expect(issues.map(i => i.key)).toEqual(['E-1', 'E-2']);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://acme.atlassian.net/rest/api/2/search/jql');
    const body = JSON.parse(init?.body as string);
    expect(body.jql).toBe('issuetype = Epic ORDER BY updated DESC');
    expect(body.fields).toContain('customfield_10011');
    expect(fetchMock.mock.calls[1][1] && JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string).nextPageToken).toBe('T2');
  });

  it('server search uses legacy POST /rest/api/2/search with startAt pagination', async () => {
    useFetch((_url, init) => {
      const body = JSON.parse((init?.body as string) ?? '{}');
      if (body.startAt === 0) {
        return { status: 200, body: { issues: [{ id: '1', key: 'E-1', fields: {} }], startAt: 0, total: 2 } };
      }
      return { status: 200, body: { issues: [{ id: '2', key: 'E-2', fields: {} }], startAt: 1, total: 2 } };
    });
    const client = serverClient();
    const issues = await client.searchEpics();
    expect(issues.map(i => i.key)).toEqual(['E-1', 'E-2']);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('https://jira.acme.internal/rest/api/2/search');
  });

  it('maps status, story points and assignee; sprint field as OBJECT', async () => {
    useFetch(() => ({
      status: 200,
      body: {
        issues: [{
          id: '10002', key: 'ED-1',
          fields: {
            summary: 'Fix login',
            status: { name: 'In Progress' },
            customfield_10011: 5,
            assignee: { displayName: 'Mia Krystof' },
            sprint: { id: 37 },
          },
        }],
      },
    }));
    const client = cloudClient();
    const issues = await client.searchEpics();
    expect(issues[0]).toEqual({
      id: '10002', key: 'ED-1', summary: 'Fix login', status: 'In Progress',
      storyPoints: 5, sprintId: '37', assignee: 'Mia Krystof',
    });
  });

  it('maps the sprint field as ARRAY (as /search and /search/jql return it)', async () => {
    useFetch(() => ({
      status: 200,
      body: { issues: [{ id: '1', key: 'ED-1', fields: { sprint: [{ id: 11, name: 's1' }, { id: 37, name: 's2' }] } }] },
    }));
    const client = cloudClient();
    const issues = await client.searchEpics();
    // Last sprint in the array is the current one
    expect((issues[0] as { sprintId: string | null }).sprintId).toBe('37');
  });

  it('getEpicIssues queries Epic Link first, falls back to parent JQL when the site removed it', async () => {
    useFetch((_url, init) => {
      const body = JSON.parse((init?.body as string) ?? '{}');
      if (/Epic Link/.test(body.jql)) {
        return { status: 400, body: { errorMessages: ["Field 'Epic Link' does not exist or you do not have permission to view it."] } };
      }
      return { status: 200, body: { issues: [{ id: '9', key: 'E-9', fields: {} }] } };
    });
    const client = cloudClient();
    const issues = await client.getEpicIssues('ACME-12');
    expect(issues.map(i => i.key)).toEqual(['E-9']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string);
    expect(secondBody.jql).toContain('parent = "ACME-12"');
  });

  it('PUTs issue updates to /rest/api/2/issue/{key}', async () => {
    useFetch(() => ({ status: 204 }));
    const client = cloudClient();
    await client.updateIssue('ED-1', { summary: 'New title' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://acme.atlassian.net/rest/api/2/issue/ED-1');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual({ fields: { summary: 'New title' } });
  });

  it('handles 204 (No Content) without parsing JSON', async () => {
    useFetch(() => ({ status: 204 }));
    const client = cloudClient();
    await expect(client.updateIssue('ED-1', {})).resolves.toBeUndefined();
  });

  it('throws a readable error on non-ok responses with Jira error JSON', async () => {
    useFetch(() => ({ status: 403, body: { errorMessages: [], errors: { license: 'no software license' } } }));
    const client = cloudClient();
    await expect(client.getBoards()).rejects.toThrow('Jira API error 403: license: no software license');
  });

  it('testConnection returns ok:false without throwing when Jira is unreachable', async () => {
    useFetch(() => { throw new Error('ECONNREFUSED'); });
    const client = cloudClient();
    const r = await client.testConnection();
    expect(r.ok).toBe(false);
  });
});

describe('toAdfDoc (Cloud description field)', () => {
  it('wraps plain text in a minimal ADF document', () => {
    const doc = toAdfDoc('Fix login flow');
    expect(doc.type).toBe('doc');
    expect(doc.version).toBe(1);
    expect(doc.content[0].type).toBe('paragraph');
    expect(doc.content[0].content).toEqual([{ type: 'text', text: 'Fix login flow' }]);
  });

  it('splits blank-line-separated paragraphs', () => {
    const doc = toAdfDoc('First\n\nSecond');
    expect(doc.content).toHaveLength(2);
    expect(doc.content[1].content).toEqual([{ type: 'text', text: 'Second' }]);
  });

  it('keeps newlines inside one paragraph as hardBreaks', () => {
    const doc = toAdfDoc('line1\nline2');
    expect(doc.content).toHaveLength(1);
    expect(doc.content[0].content).toEqual([
      { type: 'text', text: 'line1' },
      { type: 'hardBreak' },
      { type: 'text', text: 'line2' },
    ]);
  });
});
