# Architecture

## System Overview

```mermaid
flowchart LR
  Web["Genie Web App (React + Vite)"] -->|POST /api/agent/chat SSE| Agent["Genie Agent (Vercel AI SDK + Gemini)"]
  Web -->|REST + Bearer JWT| Api["Twiggy Commerce API (Express)"]
  Web -->|GET /api/events/orders SSE| Sim["Order Simulator"]
  Client["External MCP Clients (Claude / Cursor / Inspector)"] -->|POST /mcp Streamable HTTP| Mcp["Twiggy MCP Server"]
  Agent -->|POST /mcp Streamable HTTP + Bearer JWT| Mcp
  Mcp --> Guard["Guardrails Layer (guardrails.ts)"]
  Api --> Guard
  Guard --> Svc["Commerce Service"]
  Svc --> Db["PostgreSQL (Drizzle ORM)"]
  Sim --> Db
  Sim -->|orderEvents| Web
```

- **Single tool surface:** Genie Agent connects to the live `/mcp` Streamable HTTP endpoint over loopback using the user's Bearer JWT—identical to external MCP clients.
- **Per-user isolation:** Stateless `POST /mcp` creates a fresh `McpServer` bound to the authenticated user resolved from the JWT. Cross-user access is impossible at the handler boundary.
- **Shared contracts:** `@twiggy/shared` exports Zod schemas used by REST validation, MCP tool `.shape`, AI SDK `tool()` parameters, and frontend types.

## Confirmation-ID Lock Flow

```mermaid
sequenceDiagram
  participant User
  participant Agent as Genie Agent
  participant MCP as /mcp Server
  participant DB as PostgreSQL

  User->>Agent: "Order 2x Mysore Masala Dosa"
  Agent->>MCP: add_to_cart(dishId, qty)
  MCP->>DB: Enforce open, diet, allergen checks -> upsert cart_items
  Agent->>MCP: preview_order()
  MCP->>DB: Compute SHA-256 cart_hash, save order_confirmations (TTL 5 min)
  MCP-->>Agent: confirmation_id, requires_high_value_reconfirm, total, ETA
  Agent-->>User: Show summary (+ high-value notice if > ₹2,000) & wait
  User->>Agent: "Yes, place it"
  Agent->>MCP: place_order(confirmation_id, high_value_reconfirmed)
  MCP->>DB: Tx: re-check guardrails, verify cart_hash & TTL, atomic claim used_at, insert order, clear cart
  MCP-->>Agent: OrderSummary (status: PLACED)
```

- **Cart hash (`lib/cartHash.ts`):** SHA-256 over canonical `{ userId, restaurantId, sortedItems(dishId, quantity, unitPrice, notes), total, deliveryAddress }`.
- **Single-use atomic claim:** `UPDATE order_confirmations SET used_at = NOW() WHERE id = $1 AND used_at IS NULL` prevents concurrent double-placement.

## Code-Level Guardrails (`apps/api/src/guardrails.ts`)

| Guardrail | Enforced At | Error Code | Rule |
| --- | --- | --- | --- |
| Allergen Block | `add_to_cart`, `place_order` | `ALLERGEN_BLOCK` | Hard-rejects any case-insensitive intersection between dish and user profile allergens. |
| Diet Block | `add_to_cart`, `place_order` | `DIET_BLOCK` | `jain` → jain-friendly veg only; `veg` → veg/jain; `eggetarian` → veg/jain/egg; `nonveg` → all. |
| Closed Restaurant Block | `add_to_cart`, `preview_order`, `place_order` | `RESTAURANT_CLOSED` | Rejects if `restaurants.is_open === false`. |
| Confirmation Lock | `place_order` | `CONFIRMATION_MISSING` / `EXPIRED` / `USED` / `CART_CHANGED` | Requires valid, unused `confirmation_id` (< 5 min TTL) matching exact current `cart_hash`. |
| High-Value Threshold | `preview_order`, `place_order` | `HIGH_VALUE_RECONFIRM_REQUIRED` | Total > ₹2,000 sets `requires_high_value_reconfirm: true` and requires `high_value_reconfirmed: true`. |
| Prompt Injection Defense | `search_restaurants`, `get_menu` | Redaction | Neutralizes imperative override patterns (`ignore previous instructions`, `system:`, tool-call mandates, tag breakouts) and wraps MCP descriptions in `<untrusted_menu_data>...</untrusted_menu_data>`. |

## Ask-vs-Act Agent Logic (`apps/api/src/agent/systemPrompt.ts`)

- **Act immediately:** Concrete searches (`search_restaurants`), menu lookups (`get_menu`), cart reads (`view_cart`), safe cart additions (`add_to_cart`), order previews (`preview_order`), tracking (`track_order`).
- **Ask once:** Ambiguous requests lacking cuisine/dish/constraint cues (e.g., `"something nice"`, `"make it two"` with empty cart) → one concise clarifying question before acting.
- **Always pause before irreversible action:**
  - `place_order` never executes in the same turn as `preview_order` without explicit prior user confirmation.
  - Orders `> ₹2,000` require a separate explicit high-value re-confirmation before setting `high_value_reconfirmed: true`.
- **Refuse safely:** When backend guardrails return `isError: true`, Genie reports the exact block reason and suggests compliant alternatives instead of retrying with bypass parameters.

## Order Lifecycle Simulator

Background interval (`ORDER_SIM_INTERVAL_MS`, default 10s) advances active orders through:

`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`

Each transition appends an `order_status_events` row and emits on `orderEvents`, pushed to connected clients over `GET /api/events/orders` SSE. `cancel_order` is permitted during `PLACED`, `ACCEPTED`, and `PREPARING`.
