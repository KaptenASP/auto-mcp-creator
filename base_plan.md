Yes — this is a genuinely good project idea. The key is: **don’t try to “generate an MCP server from the frontend UI.”** Instead, build a system that reverse-engineers the site’s **real API surface** from browser/network behavior, then wraps those API actions as MCP tools.

MCP servers expose tools, resources, and prompts to AI clients over a standard JSON-RPC protocol. Tools are the main thing you care about here: each generated tool needs a name, description, input schema, and implementation. ([Model Context Protocol][1])

## Project name idea

**URL → MCP**

or

**AutoMCP**

## Core workflow

```txt
User provides URL
        ↓
Browser agent opens site
        ↓
Agent explores pages/forms/buttons
        ↓
Network recorder captures requests/responses
        ↓
Analyzer groups API calls into “actions”
        ↓
LLM names/describes tools + creates schemas
        ↓
Code generator creates MCP server
        ↓
Test harness validates generated tools
        ↓
User gets a working MCP server
```

## MVP scope

Start with websites that have **public or cookie-authenticated JSON APIs**.

Example targets:

```txt
https://news.ycombinator.com
https://linear.app
https://todoist.com
https://github.com
https://reddit.com
internal company dashboards
```

Avoid trying to support:

```txt
CAPTCHAs
banking sites
heavy anti-bot sites
OAuth-heavy enterprise apps
websites with no stable API
sites that forbid automation
```

## Architecture

### 1. Crawler / browser agent

Use **Playwright**.

It should:

```txt
- open the URL
- record all network requests
- record responses where possible
- detect forms, buttons, links, menus
- click around safely
- submit test inputs only in sandbox/dry-run mode
- preserve cookies/session state
```

Important: use a real browser, not just `requests`, because many modern apps generate API calls from frontend JS.

### 2. Network trace collector

Capture:

```ts
type CapturedRequest = {
  url: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  requestBody?: unknown;
  responseStatus: number;
  responseBody?: unknown;
  initiator?: string;
  pageUrl: string;
  timestamp: string;
};
```

You’ll want to ignore noise:

```txt
analytics
tracking pixels
fonts
images
static JS/CSS
Sentry/Datadog
ads
```

### 3. API action inference

Group network calls into likely API actions.

Example:

```txt
GET /api/tasks
→ list_tasks

POST /api/tasks
→ create_task

PATCH /api/tasks/:id
→ update_task

DELETE /api/tasks/:id
→ delete_task
```

Use heuristics first, LLM second.

Heuristics:

```txt
HTTP method
URL path
request body shape
response body shape
button/form text nearby
OpenAPI/Swagger discovery
GraphQL introspection if available
REST naming conventions
```

### 4. Schema generator

Convert observed request bodies into JSON Schemas.

Example observed body:

```json
{
  "title": "Buy milk",
  "due_date": "2026-04-30",
  "priority": 2
}
```

Generated MCP input schema:

```json
{
  "type": "object",
  "properties": {
    "title": { "type": "string" },
    "due_date": { "type": "string", "format": "date" },
    "priority": { "type": "integer" }
  },
  "required": ["title"]
}
```

### 5. MCP server generator

For the MVP, generate a **TypeScript MCP server**.

Use the official MCP SDK style: MCP servers can expose tools, resources, and prompts; the Python SDK and TypeScript ecosystem support transports like stdio and Streamable HTTP. ([GitHub][2])

Generated output:

```txt
generated/
  package.json
  src/
    index.ts
    auth.ts
    tools/
      list_tasks.ts
      create_task.ts
      update_task.ts
  mcp.config.json
  README.md
  .env.example
```

Each tool wraps an HTTP call:

```ts
server.tool(
  "create_task",
  {
    title: z.string(),
    due_date: z.string().optional()
  },
  async ({ title, due_date }) => {
    const res = await fetch(`${BASE_URL}/api/tasks`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ title, due_date })
    });

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(await res.json(), null, 2)
        }
      ]
    };
  }
);
```

## The real hard parts

### Auth

You probably need three modes:

```txt
1. No auth
2. User pastes API key/token
3. Browser session capture: cookies/localStorage/sessionStorage
```

For MVP, support:

```txt
- bearer token
- API key header
- cookie-based session replay
```

Do not auto-extract passwords.

### Side effects

The system must classify tools as:

```txt
READ: safe
WRITE: creates/updates/deletes things
DANGEROUS: payments, emails, irreversible actions
```

Generated MCP tools should default to requiring confirmation for writes.

### Hallucinated tools

The generator should only create tools backed by observed requests.

Bad:

```txt
"delete_user" because the LLM guessed it exists
```

Good:

```txt
"delete_project" only if DELETE /api/projects/:id was actually observed
```

### Legal / ToS

This should be positioned as:

```txt
“Generate an MCP wrapper for websites you own or are authorised to automate.”
```

Not:

```txt
“Scrape and automate any random website.”
```

## MVP build plan

### Phase 1 — Network recorder

Build a CLI:

```bash
automcp trace https://example.com
```

Output:

```txt
trace.har
requests.json
screenshots/
dom_snapshots/
```

Use Playwright and export HAR.

### Phase 2 — API classifier

Input:

```txt
requests.json
```

Output:

```json
{
  "actions": [
    {
      "name": "list_tasks",
      "method": "GET",
      "url_template": "/api/tasks",
      "input_schema": {},
      "side_effect": "read"
    }
  ]
}
```

### Phase 3 — MCP codegen

CLI:

```bash
automcp generate requests.json --out generated-mcp
```

Generates runnable MCP server.

### Phase 4 — Test harness

Run each generated tool in dry-run mode:

```bash
automcp test generated-mcp
```

Validate:

```txt
- server starts
- tools are discoverable
- schemas are valid
- read tools work
- write tools are mocked or require confirmation
```

### Phase 5 — Human review UI

A small web UI where the user can approve/edit:

```txt
Tool name
Description
Input schema
Headers/auth
Side-effect level
Sample request/response
```

This is important because 100% auto-generation will be unreliable.

## Recommended stack

```txt
Language: TypeScript
Browser automation: Playwright
Network format: HAR + custom JSON
Schema inference: json-schema-to-zod / quicktype / custom inference
LLM layer: OpenAI / Claude / Gemini
MCP SDK: official TypeScript SDK
Storage: SQLite for MVP
UI: Next.js later
```

## Codex prompt

```txt
Build an MVP called AutoMCP.

Goal:
Given a website URL, open it in a Playwright browser, record network requests/responses, infer API actions, and generate a TypeScript MCP server exposing those actions as tools.

MVP requirements:
1. CLI command: automcp trace <url>
   - Opens the URL using Playwright Chromium.
   - Records all network requests and responses.
   - Saves requests to ./output/requests.json.
   - Saves a HAR file if possible.
   - Filters out static assets, fonts, images, analytics, ads, and tracking calls.
   - Captures method, URL, headers, query params, request body, response status, response body if JSON, page URL, and timestamp.

2. CLI command: automcp infer ./output/requests.json
   - Groups similar API calls.
   - Converts dynamic path segments into templates, e.g. /api/tasks/123 -> /api/tasks/{id}.
   - Infers action names from method + path.
   - Infers JSON input schemas from query params and request bodies.
   - Classifies side effects:
     GET = read
     POST/PATCH/PUT = write
     DELETE = dangerous
   - Outputs ./output/actions.json.

3. CLI command: automcp generate ./output/actions.json --out ./generated-server
   - Generates a TypeScript MCP server.
   - Each inferred action becomes an MCP tool.
   - Uses environment variables for BASE_URL and auth headers.
   - Includes .env.example, package.json, tsconfig.json, README.md.
   - Generated write/delete tools must include a confirm: boolean input and refuse to run unless confirm is true.

4. CLI command: automcp test ./generated-server
   - Installs dependencies if needed.
   - Starts the MCP server.
   - Verifies that tools are listed successfully.

Implementation constraints:
- Use TypeScript.
- Use Playwright.
- Use Zod for schemas.
- Keep the project modular:
  src/trace.ts
  src/infer.ts
  src/generate.ts
  src/test.ts
  src/types.ts
  src/index.ts
- Do not use real credentials.
- Do not bypass CAPTCHAs, paywalls, or anti-bot systems.
- Do not generate tools that were not backed by observed network requests.

Deliver:
- Working CLI.
- Example generated MCP server.
- README with setup and usage.
```

## Best MVP demo

Use a tiny fake app first.

Build:

```txt
localhost:3000/tasks
```

With API routes:

```txt
GET /api/tasks
POST /api/tasks
PATCH /api/tasks/:id
DELETE /api/tasks/:id
```

Then AutoMCP should discover and generate:

```txt
list_tasks
create_task
update_task
delete_task
```

That proves the pipeline before trying real websites.

[1]: https://modelcontextprotocol.io/specification/2025-11-25?utm_source=chatgpt.com "Specification"
[2]: https://github.com/modelcontextprotocol/python-sdk?utm_source=chatgpt.com "MCP Python SDK"
