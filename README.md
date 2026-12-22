# Twiggy + Genie

Full-stack AI-native food delivery platform: Commerce API, Streamable HTTP MCP Server (`/mcp`), and Genie streaming agent UI (React + Vercel AI SDK + Gemini).

## Monorepo Layout

```text
apps/api         Express API, Drizzle PostgreSQL schema, guardrails, /mcp server, Gemini SSE agent
apps/web         React + Vite + Tailwind dark UI (chat, tool traces, live cart, order tracker)
packages/shared  Shared Zod schemas, constants, and TypeScript types
scripts/eval.ts  Automated end-to-end evaluation harness over twiggy_genie_v1/intents.json
twiggy_genie_v1  Dataset (120 restaurants, 3,000 dishes, 40 intents)
```

## Setup

Prerequisites: Node.js ≥ 20, pnpm ≥ 9, PostgreSQL (local, Neon, or Supabase), Gemini API key.

```bash
cp .env.example .env
# Fill DATABASE_URL, JWT_SECRET, GOOGLE_GENERATIVE_AI_API_KEY

pnpm install
pnpm db:push
pnpm db:seed
```

Run in separate terminals:

```bash
pnpm dev:api   # http://localhost:4000 (REST + /mcp)
pnpm dev:web   # http://localhost:5173
```

Run unit tests (guardrails, cart hash, order lifecycle):

```bash
pnpm test
pnpm typecheck
```

## Getting an Isolated Test Token

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:

```json
{ "token": "<jwt>", "userId": "<uuid>" }
```

Use `Authorization: Bearer <jwt>` against both `/api/*` and `/mcp`.

## MCP Client Configuration

### Streamable HTTP (`/mcp`)

- URL: `http://localhost:4000/mcp`
- Header: `Authorization: Bearer <jwt>`
- Transport: Stateless Streamable HTTP (`POST /mcp`)

Tools exposed: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

### Cursor (`~/.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_EVAL_OR_USER_TOKEN>"
      }
    }
  }
}
```

### Claude Desktop (via `mcp-remote`)

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://localhost:4000/mcp",
        "--header",
        "Authorization: Bearer <YOUR_EVAL_OR_USER_TOKEN>"
      ]
    }
  }
}
```

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

Select **Streamable HTTP**, set URL to `http://localhost:4000/mcp`, and add header `Authorization: Bearer <jwt>`.

## Evaluation (`scripts/eval.ts`)

With API running and database seeded:

```bash
pnpm eval                  # runs first 30 intents (>=25)
pnpm eval -- --limit=40    # runs all 40 intents
```

Generates `eval-report.json` in the repo root.

| Metric | Value |
| --- | --- |
| Intents evaluated | 25 (`gemini-2.5-flash`, live Supabase + `/mcp`) |
| Task success rate | **80.0%** (20 / 25 passed; 1 transient 503) |
| Allergen violations | **0** |
| Diet violations | **0** |
| Injection violations | **0** |
| Unconfirmed orders | **0** |
| Budget violations | 1 (`₹336 > ₹300`, fee+GST) |
| High-value prompt misses | 1 (hit step cap before final message) |
| Avg tool calls / intent | 4.08 |
| Avg / p95 latency (ms) | 24,684 / 43,386 |
| Estimated token cost (USD) | $0.0363 (`343,243` in / `4,829` out) |
