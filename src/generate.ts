import fs from 'fs/promises';
import path from 'path';
import { InferredAction, JsonSchema } from './types.js';

export async function runGenerate(actionsFile: string, outDir: string, serverName: string = "generated-mcp-server") {
  const content = await fs.readFile(actionsFile, 'utf-8');
  const actions: InferredAction[] = JSON.parse(content);

  await fs.mkdir(outDir, { recursive: true });
  await fs.mkdir(path.join(outDir, 'src'), { recursive: true });
  await fs.mkdir(path.join(outDir, 'src', 'tools'), { recursive: true });

  await generateBoilerplate(outDir, serverName);

  const toolNames: string[] = [];

  for (const action of actions) {
    await generateTool(action, outDir);
    toolNames.push(action.name);
  }

  await generateIndex(outDir, toolNames, serverName);
  console.log(`[generate] Generated MCP server in ${outDir}`);
}

async function generateBoilerplate(outDir: string, serverName: string) {
  const pkgJson = {
    name: serverName,
    version: "1.0.0",
    type: "module",
    scripts: {
      build: "tsc",
      start: "node dist/index.js"
    },
    dependencies: {
      "@modelcontextprotocol/sdk": "^1.0.1",
      "zod": "^3.22.4",
      "dotenv": "^16.4.5"
    },
    devDependencies: {
      "typescript": "^5.4.0",
      "@types/node": "^20.0.0"
    }
  };

  const tsconfig = {
    compilerOptions: {
      target: "ES2022",
      module: "NodeNext",
      moduleResolution: "NodeNext",
      outDir: "./dist",
      rootDir: "./src",
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true
    },
    include: ["src/**/*"]
  };

  const envExample = `BASE_URL=https://example.com\nAUTH_TOKEN=\n`;

  const readme = `# Generated MCP Server\n\nRun \`npm install\` and \`npm run build\` to get started.`;

  await fs.writeFile(path.join(outDir, 'package.json'), JSON.stringify(pkgJson, null, 2));
  await fs.writeFile(path.join(outDir, 'tsconfig.json'), JSON.stringify(tsconfig, null, 2));
  await fs.writeFile(path.join(outDir, '.env.example'), envExample);
  await fs.writeFile(path.join(outDir, 'README.md'), readme);
}

function jsonSchemaToZod(schema: JsonSchema): string {
  if (schema.type === 'string') return 'z.string()';
  if (schema.type === 'integer' || schema.type === 'number') return 'z.number()';
  if (schema.type === 'boolean') return 'z.boolean()';
  if (schema.type === 'array' && schema.items) return `z.array(${jsonSchemaToZod(schema.items)})`;
  if (schema.type === 'object') {
    const props = schema.properties || {};
    const required = schema.required || [];
    
    let zodStr = 'z.object({\n';
    for (const [k, v] of Object.entries(props)) {
      const isRequired = required.includes(k);
      zodStr += `    ${k}: ${jsonSchemaToZod(v)}${isRequired ? '' : '.optional()'},\n`;
    }
    zodStr += '  })';
    return zodStr;
  }
  return 'z.any()';
}

async function generateTool(action: InferredAction, outDir: string) {
  const needsConfirm = action.sideEffect === 'write' || action.sideEffect === 'dangerous';
  
  let zodSchemaStr = jsonSchemaToZod(action.inputSchema);
  
  if (needsConfirm) {
    if (zodSchemaStr.endsWith('})')) {
       // inject confirm into the object.
       // Note: zodSchemaStr ends with "  })" but might have a trailing comma before the newline.
       // The safest way is to just inject it before the closing '}'
       const lastBraceIndex = zodSchemaStr.lastIndexOf('}');
       const prefix = zodSchemaStr.slice(0, lastBraceIndex);
       const suffix = zodSchemaStr.slice(lastBraceIndex);
       zodSchemaStr = prefix + `    confirm: z.boolean().describe("You MUST set this to true to execute this mutating action")\n  ` + suffix;
    } else if (zodSchemaStr === 'z.any()') {
       zodSchemaStr = `z.object({ confirm: z.boolean().describe("You MUST set this to true to execute this mutating action") })`;
    }
  }

  // Generate URL interpolation logic
  let urlInterpolation = `\`\${baseUrl}${action.urlTemplate.replace(/\{([^}]+)\}/g, '${args.$1}')}\``;

  const code = `import { z } from "zod";

export const schema = ${zodSchemaStr};

export const definition = {
  name: "${action.name}",
  description: "${action.description}",
  inputSchema: {
    type: "object" as const,
    properties: {} // We rely on Zod parsing for the real schema definition inside the tool handler if needed, or pass it up
  }
};

export async function handler(args: any, baseUrl: string, headers: Record<string, string>) {
  ${needsConfirm ? `
  if (args.confirm !== true) {
    throw new Error("Execution aborted: You must explicitly set confirm: true to run this dangerous action.");
  }
  ` : ''}

  const url = ${urlInterpolation};
  
  // Extract query params and body based on our known schemas
  const queryParams = new URLSearchParams();
  const bodyPayload: Record<string, any> = {};
  
  // A naive MVP mapping - just throw everything except path params and 'confirm' into the body
  for (const [k, v] of Object.entries(args)) {
    if (k === 'confirm') continue;
    if ("${action.urlTemplate}".includes(\`{\${k}}\`)) continue;
    bodyPayload[k] = v;
  }

  const options: RequestInit = {
    method: "${action.method}",
    headers: { ...headers }
  };

  if (["POST", "PUT", "PATCH"].includes("${action.method}")) {
    options.headers = { ...options.headers, "Content-Type": "application/json" };
    options.body = JSON.stringify(bodyPayload);
  }

  const res = await fetch(url, options);
  let resText = await res.text();
  try {
     resText = JSON.stringify(JSON.parse(resText), null, 2);
  } catch {}

  return {
    content: [
      {
        type: "text",
        text: \`Status: \${res.status}\\n\\n\${resText}\`
      }
    ]
  };
}
`;

  await fs.writeFile(path.join(outDir, 'src', 'tools', `${action.name}.ts`), code);
}

async function generateIndex(outDir: string, toolNames: string[], serverName: string) {
  const imports = toolNames.map(t => `import * as ${t} from "./tools/${t}.js";`).join('\n');
  
  const toolDefs = toolNames.map(t => `
    {
      name: ${t}.definition.name,
      description: ${t}.definition.description,
      // For MVP, we'll let the user rely on descriptions or we can parse Zod to JSON Schema here
      inputSchema: {
        type: "object",
        properties: {
          // Dynamic generation based on zod schema is complex, so we will pass raw object 
          // or use zodToJsonSchema in a real implementation.
          payload: { type: "object", description: "JSON payload corresponding to the tool parameters" },
          confirm: { type: "boolean", description: "Required for write actions" }
        }
      }
    }`).join(',\n');

  const toolHandlers = toolNames.map(t => `
    if (request.params.name === "${t}") {
      const args = ${t}.schema.parse(request.params.arguments);
      return await ${t}.handler(args, BASE_URL, headers);
    }`).join(' else ');

  const code = `import "dotenv/config.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";

${imports}

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const AUTH_TOKEN = process.env.AUTH_TOKEN;

const server = new Server(
  { name: "${serverName}", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      ${toolDefs}
    ]
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const headers: Record<string, string> = {};
  if (AUTH_TOKEN) {
    headers["Authorization"] = \`Bearer \${AUTH_TOKEN}\`;
  }

  try {
    ${toolHandlers}
    throw new McpError(ErrorCode.MethodNotFound, \`Unknown tool: \${request.params.name}\`);
  } catch (error: any) {
    return {
      content: [
        {
          type: "text",
          text: \`Error executing tool: \${error.message}\`,
        },
      ],
      isError: true,
    };
  }
});

async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.log("Generated MCP server running on stdio");
}

run().catch(console.error);
`;

  await fs.writeFile(path.join(outDir, 'src', 'index.ts'), code);
}
