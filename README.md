# SoulPlan

Open source visual planning software for sprint and release management.

## Features

- **Multi-project support** — project switcher in the header, archive/restore, delete
- **User accounts** — register and login with password hashing, or join as a guest
- **Project sharing** — invite others via reusable token-based share links
- **Realtime collaboration** — SSE-based live cursors, presence indicators, and automatic board reload on mutations
- **Visual board** — releases contain sprints, sprints contain tasks, laid out left-to-right
- **Editable board name** with live stats
- **Release navigation** — jump-to-release from the header
- **Drag and drop** — move tasks between sprints by dragging (reassigns instantly)
- **Dependency lines** — SVG Bézier curves connecting tasks to show blockers, with theme-aware coloring and click-to-delete
- **Capacity tracking** — per-sprint capacity with visual over-allocation warnings
- **Color coding** — critical tasks, custom colors per card
- **Sticky notes** — free-floating notes with polymorphic connections to tasks, sprints, or releases
- **Miro-style pan canvas** — space+drag or middle-click to pan around the board
- **Dark mode** — light / dark / system toggle with FOUC prevention
- **AI task breakdown** — describe a project idea and get a reviewed backlog of work tasks and spikes (timeboxed investigations of unknowns), editable before adding to a sprint
- **Burndown chart** — per-sprint ideal vs actual burn on task completion, with pace badge
- **Jira integration** — per-project Jira Cloud/Server config, epic import, two-way sync, auto-sync scheduler

## Tech Stack

- **Next.js 16** + React 19 + TypeScript
- **Tailwind CSS v4** for styling
- **Lucide** icon set
- **@dnd-kit** for drag-and-drop
- **sql.js** (WASM SQLite) for persistence — runs entirely in the browser, no external DB needed
- **SSE** (Server-Sent Events) for realtime collaboration
- **Node.js `crypto.scrypt`** for password hashing

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Register an account or join an existing project via a share link.

### AI breakdown (optional)

The **AI breakdown** button (header sparkles icon) turns a project idea into a **preview** of proposed work tasks and spikes for unknowns — nothing is created until you confirm. In the preview you can tick/untick items, flip Task↔Spike, edit every field, and **ask the AI to adjust** (quick chips like "Add more spikes" / "Split large tasks" or free-text instructions) — the revised list keeps your edits and unselected state. It talks to any OpenAI-compatible chat-completions endpoint. Configure it with environment variables:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SOULPLAN_AI_API_KEY` | yes | — | Bearer token for the endpoint (feature is hidden behind a 503 message without it) |
| `SOULPLAN_AI_BASE_URL` | no | `https://api.openai.com/v1` | Any OpenAI-compatible base URL (OpenAI, OpenRouter, Ollama, LM Studio…) |
| `SOULPLAN_AI_MODEL` | no | `gpt-4o-mini` | Model id |

Example: `SOULPLAN_AI_API_KEY=sk-… npm run dev`. Other useful env vars: `SOULPLAN_ENCRYPTION_KEY` (Jira token encryption), `SOULPLAN_JIRA_SCHEDULER=off` (disable auto-sync polling).

## Testing

```bash
npm test
# or
npx jest
```

Tests live in `src/lib/__tests__/` and cover the transform functions, auth logic, realtime EventBus, schema migrations, and query functions.

## Clearing the Build Cache

`next build` / `next dev` regenerate caches automatically — you don't normally need to clear them. If you hit confusing errors pointing at files or routes that no longer exist in the source (stale generated types, phantom `.next/` references), clear the cache:

```bash
npm run clean
```

Then rebuild or restart. This removes the `.next/` directory so the next build regenerates it from scratch.

## Resetting the Database

The SQLite DB lives at `data/soul-plan.db`. To start fresh (re-run all migrations from V1, lose all data), delete it:

```bash
npm run reset-db
```

The next `dev` / `start` will recreate it and apply every migration in order.

## Docker

Pre-built images are published to GHCR on every push to `master` and on `v0.1*` tags. Images are `linux/amd64` only — Tailwind CSS and Lightning CSS have cross-platform optional deps that don't build on arm64.

```bash
# Pull and run (persists the SQLite DB in a named volume)
docker run -d --name soulplan -p 3000:3000 -v soulplan-data:/app/data ghcr.io/s0uldrag0n/soulplan:latest
```

Open [http://localhost:3000](http://localhost:3000).

Or use the included `docker-compose.yml`:

```bash
docker compose up -d
```

Available tags:
- `:latest` — tracks `master`
- `:v0.1` — latest `v0.1.*` release
- `:sha-<short>` — every build, for pinning/reproducibility

## License

MIT