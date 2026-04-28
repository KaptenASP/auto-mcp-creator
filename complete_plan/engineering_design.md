# AutoMCP: Engineering Design and Implementation Plan

AutoMCP helps a user create an MCP server for a website they own or are authorized to automate. It does this by opening the site in a real browser, recording the site's actual network behavior, inferring API actions from observed requests, and generating a TypeScript MCP server whose tools wrap those observed APIs.

The product goal is not to scrape arbitrary sites or invent APIs from the visible UI. The generated server must only expose tools backed by captured network requests.

## MVP Product Flow

```txt
User provides URL
        |
        v
Playwright browser opens site
        |
        v
User or scripted agent explores pages, forms, buttons, and menus
        |
        v
Network recorder captures requests, responses, HAR, screenshots, and DOM snapshots
        |
        v
Classifier groups requests into API actions
        |
        v
Schema inferencer creates JSON Schema / Zod-compatible inputs
        |
        v
Human review step approves names, schemas, auth, and side-effect levels
        |
        v
Generator creates a runnable TypeScript MCP server
        |
        v
Test harness validates discovery, schemas, and safe execution behavior
```

## Scope

### MVP Supports

- Public JSON APIs.
- Cookie-authenticated JSON APIs.
- Bearer token and API key based auth.
- REST-like endpoints discovered from browser traffic.
- Basic GraphQL detection from observed operations.
- Human-approved tool generation from captured requests.
- TypeScript MCP servers using stdio transport.

### MVP Does Not Support

- CAPTCHAs, paywalls, banking flows, or anti-bot bypasses.
- Automatic password extraction.
- Credential phishing or hidden secret extraction.
- Generating tools that were guessed by an LLM but not observed.
- Irreversible production actions without explicit confirmation.
- Sites where automation is forbidden by policy or terms.

## Architecture

AutoMCP is a TypeScript CLI with a small local sandbox app and a generated-server template.

```txt
src/
  index.ts          CLI entrypoint
  types.ts          Shared trace/action/codegen types
  trace.ts          Playwright browser and network recorder
  filters.ts        Static asset, analytics, ad, and tracking filters
  infer.ts          Endpoint grouping, path templating, schema inference
  review.ts         Human review data model and edit flow
  generate.ts       TypeScript MCP server code generator
  auth.ts           Auth-mode modeling for generated servers
  test.ts           MCP client test harness
  sandbox/          Local demo target app

output/
  trace.har
  requests.json
  actions.json
  screenshots/
  dom_snapshots/

generated-server/
  package.json
  tsconfig.json
  README.md
  .env.example
  src/
    index.ts
    auth.ts
    http.ts
    tools/
```

## Core Data Models

### Captured Request

```ts
export type CapturedRequest = {
  id: string;
  url: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "HEAD";
  headers: Record<string, string>;
  queryParams: Record<string, string | string[]>;
  requestBody?: unknown;
  responseStatus?: number;
  responseHeaders?: Record<string, string>;
  responseBody?: unknown;
  responseBodyType?: "json" | "text" | "empty" | "binary" | "unavailable";
  pageUrl: string;
  initiator?: string;
  timestamp: string;
  nearbyText?: string[];
  screenshotPath?: string;
  domSnapshotPath?: string;
};
```

### Inferred Action

```ts
export type InferredAction = {
  id: string;
  name: string;
  description: string;
  method: string;
  urlTemplate: string;
  pathParams: Record<string, { type: "string" | "number" }>;
  querySchema: JsonSchema;
  bodySchema: JsonSchema;
  inputSchema: JsonSchema;
  sideEffect: "read" | "write" | "dangerous";
  authMode: "none" | "bearer" | "apiKey" | "cookieSession" | "custom";
  observedRequestIds: string[];
  sampleRequest?: CapturedRequest;
  sampleResponse?: unknown;
  reviewed: boolean;
};
```

## CLI Commands

### `automcp trace <url>`

Opens the target URL in Playwright Chromium, records relevant traffic, and writes trace artifacts.

Required output:

```txt
output/trace.har
output/requests.json
output/screenshots/
output/dom_snapshots/
```

Responsibilities:

- Launch a real browser with a persistent context so cookies and local storage can be reused.
- Record requests and responses, including JSON request/response bodies where available.
- Capture page URL, timestamp, initiator, nearby UI text, screenshots, and DOM snapshots.
- Filter static assets, fonts, images, CSS, JS bundles, analytics, ads, trackers, and monitoring endpoints.
- Export a HAR file for debugging and future replay.
- Allow manual exploration by default and optional scripted exploration for the sandbox.
- Never auto-fill credentials or extract passwords.

Initial command shape:

```bash
automcp trace <url> --out ./output --manual
automcp trace http://localhost:3000/tasks --out ./output --script sandbox
```

### `automcp infer <requests.json>`

Converts raw captured traffic into candidate API actions.

Responsibilities:

- Group requests by method plus templated URL path.
- Detect dynamic path segments such as `/api/tasks/123` -> `/api/tasks/{id}`.
- Infer candidate action names from method, resource path, nearby UI text, and body shape.
- Infer JSON Schema from query params, path params, and request bodies.
- Classify side effects:
  - `GET` and safe GraphQL queries -> `read`
  - `POST`, `PUT`, and `PATCH` -> `write`
  - `DELETE`, payment-like, email-like, invite-like, or irreversible actions -> `dangerous`
- Detect OpenAPI/Swagger documents when present and use them to improve schemas.
- Detect GraphQL requests and group by operation name where available.
- Write `actions.json`.

The inferencer may use an LLM to improve names and descriptions, but the LLM must not add actions that are not backed by `observedRequestIds`.

Initial command shape:

```bash
automcp infer ./output/requests.json --out ./output/actions.json
```

### `automcp review <actions.json>`

Provides a human approval/edit step before code generation.

MVP can start as a terminal flow. A small Next.js UI can be added after the CLI path works.

Reviewable fields:

- Tool name.
- Tool description.
- Input schema.
- Auth mode and required environment variables.
- Side-effect level.
- Sample request and response.
- Whether the action should be included in generated output.

The generator should skip unreviewed actions unless the user passes an explicit `--allow-unreviewed` flag.

Initial command shape:

```bash
automcp review ./output/actions.json --out ./output/actions.reviewed.json
```

### `automcp generate <actions.json> --out <dir>`

Generates a runnable TypeScript MCP server.

Generated project:

```txt
generated-server/
  package.json
  tsconfig.json
  README.md
  .env.example
  src/
    index.ts
    auth.ts
    http.ts
    tools/
      list_tasks.ts
      create_task.ts
      update_task.ts
      delete_task.ts
```

Responsibilities:

- Use the official TypeScript MCP SDK and Zod.
- Register one MCP tool per approved inferred action.
- Use environment variables for `BASE_URL`, auth headers, and cookie session values.
- Generate `authHeaders()` and cookie helpers for supported auth modes.
- Generate path/query/body interpolation from the inferred schema.
- Include `confirm: boolean` in write and dangerous tool schemas.
- Refuse to run write and dangerous tools unless `confirm === true`.
- Return MCP-compatible content with status, response headers where useful, and formatted JSON/text response body.
- Include README instructions for setup, auth configuration, and safety notes.

Initial command shape:

```bash
automcp generate ./output/actions.reviewed.json --out ./generated-server
```

### `automcp test <generated-server>`

Starts the generated MCP server and validates basic behavior.

Responsibilities:

- Install dependencies if needed, or clearly report that install is required.
- Build the generated TypeScript project.
- Spawn the server over stdio.
- List tools and verify the expected tools are discoverable.
- Validate tool schemas are syntactically valid.
- Execute read tools against the sandbox or a configured target.
- Verify write and dangerous tools reject calls without `confirm: true`.
- Support dry-run mode where mutating HTTP calls are mocked or blocked.

Initial command shape:

```bash
automcp test ./generated-server --actions ./output/actions.reviewed.json
```

## Auth Design

MVP auth modes:

```txt
none
bearer token
API key header
cookie session replay
```

Generated `.env.example` should include only the variables required by selected actions:

```txt
BASE_URL=https://example.com
AUTH_MODE=bearer
BEARER_TOKEN=
API_KEY_HEADER=x-api-key
API_KEY_VALUE=
COOKIE_HEADER=
```

Rules:

- Do not store real credentials in generated source.
- Do not auto-extract passwords.
- Cookie replay is opt-in and should be documented as sensitive.
- Redact `authorization`, `cookie`, `set-cookie`, and known secret-like headers in trace files by default, with an explicit secure override for local-only debugging.

## Safety Design

AutoMCP should treat side effects conservatively.

- `read`: can be invoked by tests when target configuration is present.
- `write`: generated tool requires `confirm: true`.
- `dangerous`: generated tool requires `confirm: true` and should include a stronger description warning.

Dangerous heuristics include:

- `DELETE` requests.
- Paths or bodies containing terms like `payment`, `charge`, `refund`, `email`, `invite`, `send`, `publish`, `deploy`, `delete`, `archive`, or `cancel`.
- Non-idempotent GraphQL mutations.

The test harness must prove that write and dangerous tools reject unconfirmed calls.

## Inference Strategy

Use deterministic heuristics first and LLM assistance second.

Deterministic heuristics:

- HTTP method.
- URL path nouns and verbs.
- Repeated path patterns.
- Query param and request body shapes.
- Response body shape.
- Nearby button, form, label, and link text.
- OpenAPI/Swagger discovery.
- GraphQL operation name and operation type.

LLM-assisted fields:

- Tool name cleanup.
- Tool description.
- Parameter descriptions.
- Ambiguity notes for human review.

Hard rule: LLM output cannot create actions without observed request evidence.

## Implementation Epics

## Epic 1: Repository Scaffolding and Sandbox

**Goal:** Establish the TypeScript CLI and a deterministic local target app that proves the pipeline before trying real websites.

Tasks:

- Initialize a Node.js project with TypeScript, ESLint, Prettier, and Vitest.
- Add CLI subcommands: `trace`, `infer`, `review`, `generate`, and `test`.
- Add shared types in `src/types.ts`.
- Build a sandbox task app with:
  - `GET /api/tasks`
  - `POST /api/tasks`
  - `PATCH /api/tasks/:id`
  - `DELETE /api/tasks/:id`
- Add a minimal frontend at `/tasks` that triggers those endpoints through browser `fetch`.

Testing:

- `automcp --help` lists all subcommands.
- Sandbox API tests pass.
- Sandbox frontend triggers the expected API calls.

## Epic 2: Network Recorder

**Goal:** Capture browser-driven API traffic with enough context for reliable action inference.

Tasks:

- Integrate Playwright Chromium.
- Implement request/response listeners.
- Implement HAR export.
- Capture screenshots and DOM snapshots at navigation and interaction checkpoints.
- Normalize captured data into `CapturedRequest`.
- Implement filtering for static assets, analytics, ads, trackers, monitoring, and binary responses.
- Add sensitive-header redaction.

Testing:

- Run the sandbox app.
- Run `automcp trace http://localhost:3000/tasks --script sandbox`.
- Confirm `requests.json` includes task API calls and excludes favicon/static assets.
- Confirm `trace.har`, screenshots, and DOM snapshots are created.

## Epic 3: API Classifier and Schema Inference

**Goal:** Turn raw traffic into candidate MCP tool definitions.

Tasks:

- Implement method + path grouping.
- Implement dynamic segment templating.
- Infer path, query, and body schemas.
- Infer tool names like `list_tasks`, `create_task`, `update_task`, and `delete_task`.
- Classify side effects.
- Detect GraphQL operations and group by operation name.
- Preserve `observedRequestIds` for every action.
- Emit `actions.json`.

Testing:

- Use mocked sandbox traces with multiple task IDs.
- Verify route collapsing for `/api/tasks/{id}`.
- Verify schemas include body fields like `title`, `due_date`, and `priority`.
- Verify `DELETE` is classified as `dangerous`.
- Verify no action exists without observed request IDs.

## Epic 4: Human Review

**Goal:** Add a required approval point so generated MCP tools are understandable and safe.

Tasks:

- Implement terminal review flow for candidate actions.
- Allow editing name, description, input schema, auth mode, and side-effect level.
- Allow excluding actions.
- Mark approved actions as `reviewed: true`.
- Write `actions.reviewed.json`.

Testing:

- Review sandbox actions and approve all four tools.
- Exclude one action and confirm generation skips it.
- Change a tool name and confirm the generator uses the reviewed name.

## Epic 5: MCP Server Code Generation

**Goal:** Generate a standalone TypeScript MCP server from reviewed actions.

Tasks:

- Create project templates for `package.json`, `tsconfig.json`, `.env.example`, and `README.md`.
- Generate `src/index.ts`, `src/auth.ts`, `src/http.ts`, and one file per tool.
- Convert JSON Schema into Zod-compatible tool inputs.
- Generate URL path interpolation, query serialization, and JSON body handling.
- Add confirmation gates for `write` and `dangerous` tools.
- Redact sensitive values from logs and errors.

Testing:

- Run `automcp generate ./output/actions.reviewed.json --out ./generated-server`.
- Run `npm install` and `npm run build` in `generated-server`.
- Confirm generated tools compile and register.
- Confirm write/dangerous tools include `confirm`.

## Epic 6: MCP Test Harness

**Goal:** Validate that generated servers conform to MCP expectations and enforce safety gates.

Tasks:

- Build a small MCP client using the official SDK.
- Spawn generated servers over stdio.
- List tools and compare against reviewed actions.
- Validate schemas.
- Execute read tools against the sandbox.
- Verify write/dangerous tools reject calls without confirmation.
- Add dry-run mode for mutating tools.

Testing:

- Run the full sandbox pipeline:

```bash
automcp trace http://localhost:3000/tasks --script sandbox
automcp infer ./output/requests.json
automcp review ./output/actions.json --approve-all --out ./output/actions.reviewed.json
automcp generate ./output/actions.reviewed.json --out ./generated-server
automcp test ./generated-server --actions ./output/actions.reviewed.json
```

- Confirm tool discovery, schema validation, read execution, and unconfirmed-write rejection pass.

## Epic 7: Real-Site Readiness

**Goal:** Make the MVP useful beyond the sandbox while staying inside authorization and safety boundaries.

Tasks:

- Add `--manual` trace sessions with clear instructions for user-driven exploration.
- Add auth configuration prompts for bearer token, API key, and cookie session replay.
- Add better domain allow-listing so generated tools only call the intended host by default.
- Add trace summaries showing detected endpoints and filtered noise.
- Add failure explanations for unsupported sites.

Testing:

- Test against a public demo JSON app.
- Test against a user-provided authorized app with cookie auth.
- Confirm generated `README.md` explains required auth and limitations.

## Later Work

- Next.js review UI for approving and editing tools.
- SQLite persistence for projects, traces, and reviews.
- OpenAPI import/export.
- Rich GraphQL support.
- Streamable HTTP transport for generated MCP servers.
- Replay-based tests from HAR.
- Safer mutating-tool sandboxing.
- Plugin templates for common auth providers.

## Definition of Done for MVP

The MVP is complete when:

- A user can run the full sandbox pipeline end to end.
- AutoMCP captures browser traffic from a real Playwright session.
- AutoMCP infers actions only from observed requests.
- A human can review and approve generated tools.
- AutoMCP generates a TypeScript MCP server that builds successfully.
- Generated read tools can call the sandbox API.
- Generated write and dangerous tools require explicit confirmation.
- The README clearly states that the tool is for sites the user owns or is authorized to automate.
